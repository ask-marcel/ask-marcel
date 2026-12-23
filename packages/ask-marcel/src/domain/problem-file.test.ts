import { describe, expect, it } from 'bun:test';
import { isProblemFile, keepRunsFlags, mergeReadings, readProblemFile } from './problem-file.ts';

const PATH = '_runs/2026-12-07T10-57-33.400Z/problems.jsonl';
const NO_ACCESS = 'no access: you cannot open it at the source, ask its owner to share it with you';

// One row of the problem file of ask-marcel-office-sync, version 1. Made-up names.
const rowOf = (fields: Readonly<Record<string, unknown>>): string =>
  JSON.stringify({
    version: 1,
    run: '2026-12-07T10:57:33.400Z',
    source_kind: 'chats',
    source: 'Chats',
    list: 'no-access',
    place: 'Project chat',
    day: '2026-12-06',
    item: 'plan.xlsx',
    kind: 'accessDenied',
    message: NO_ACCESS,
    message_id: '1733400000000',
    url: 'https://example.com/plan',
    ...fields,
  });

const CHAT_FILE = {
  sourceKind: 'chats',
  source: 'Chats',
  place: 'Project chat',
  day: '2026-12-06',
  file: 'plan.xlsx',
  messageId: '1733400000000',
  url: 'https://example.com/plan',
};
const WHOLE_CHAT = rowOf({ place: 'Budget chat', day: null, item: 'Budget chat', message_id: null, url: null });

describe('the problem file of an ask-marcel-office-sync run', () => {
  it('a no-access row of a chat file is one file with its kind, source, place, day, name, message id and link', () => {
    expect(readProblemFile(PATH, `${rowOf({})}\n`)).toEqual({ files: [CHAT_FILE], whole: [], unread: [] });
  });

  it('a refused linked file of a mail has the thread note as its place and no day', () => {
    const mail = rowOf({ source_kind: 'mailbox', source: 'Mailbox', place: 'threads/2026-12-01-offer/offer.md', day: null, item: 'offer.pdf' });

    expect(readProblemFile(PATH, mail).files).toEqual([
      {
        sourceKind: 'mailbox',
        source: 'Mailbox',
        place: 'threads/2026-12-01-offer/offer.md',
        day: null,
        file: 'offer.pdf',
        messageId: '1733400000000',
        url: 'https://example.com/plan',
      },
    ]);
  });

  it('a full chat or channel that refuses the owner is a whole place, not a file', () => {
    const channel = rowOf({ source_kind: 'team', source: 'Team one', place: 'General', day: null, item: 'General', message_id: null, url: null });

    expect(readProblemFile(PATH, [WHOLE_CHAT, channel].join('\n'))).toEqual({
      files: [],
      whole: [
        { sourceKind: 'chats', source: 'Chats', place: 'Budget chat' },
        { sourceKind: 'team', source: 'Team one', place: 'General' },
      ],
      unread: [],
    });
  });

  it('a row with no place, from a source that gives none, is a file named by its item', () => {
    const site = rowOf({ source_kind: 'site', source: 'Site one', place: null, day: null, item: 'Shared/plan.xlsx', message_id: null, url: null });

    expect(readProblemFile(PATH, site)).toEqual({
      files: [{ sourceKind: 'site', source: 'Site one', place: null, day: null, file: 'Shared/plan.xlsx', messageId: null, url: null }],
      whole: [],
      unread: [],
    });
  });

  it('a chat row whose item is not its place, or that has a day, stays a file', () => {
    const named = rowOf({ place: 'Budget chat', day: null, item: 'costs.pdf', message_id: null, url: null });
    const dated = rowOf({ place: 'Budget chat', item: 'Budget chat' });
    const group = rowOf({ source_kind: 'group', source: 'Group one', place: 'Budget chat', day: null, item: 'Budget chat', message_id: null, url: null });

    const read = readProblemFile(PATH, [named, dated, group].join('\n'));

    expect(read.whole).toEqual([]);
    expect(read.files.map((file) => file.file)).toEqual(['costs.pdf', 'Budget chat', 'Budget chat']);
  });

  it('the failed and given-up rows are not files with no access', () => {
    const failed = rowOf({ list: 'failed', kind: 'transient', message: 'transient: timeout' });
    const givenUp = rowOf({ list: 'given-up', kind: 'permanent', message: 'permanent: 500' });

    expect(readProblemFile(PATH, [failed, givenUp].join('\n'))).toEqual({ files: [], whole: [], unread: [] });
  });

  it('a line that is not a row of version 1 is unread, with its file, its text and why; empty lines and Windows line ends are fine', () => {
    const notJson = '{ not json';
    const array = '[1, 2]';
    const version2 = rowOf({ version: 2 });
    const noVersion = JSON.stringify({ list: 'no-access' });
    const noList = rowOf({ list: 3 });
    const noItem = rowOf({ item: 7 });
    const badPlace = rowOf({ place: 4 });
    const badDay = rowOf({ day: false });
    const badId = rowOf({ message_id: 9 });
    const badUrl = rowOf({ url: {} });
    const badKind = rowOf({ source_kind: null });
    const badSource = rowOf({ source: '' });
    const text = ['', notJson, array, version2, noVersion, noList, noItem, badPlace, badDay, badId, badUrl, badKind, badSource, rowOf({}), ''].join('\r\n');

    const read = readProblemFile(PATH, text);

    expect(read.files).toEqual([CHAT_FILE]);
    expect(read.unread).toEqual([
      { path: PATH, line: notJson, why: 'not a JSON object' },
      { path: PATH, line: array, why: 'not a JSON object' },
      { path: PATH, line: version2, why: 'version 2, not 1' },
      { path: PATH, line: noVersion, why: 'version undefined, not 1' },
      ...[noList, noItem, badPlace, badDay, badId, badUrl, badKind, badSource].map((line) => ({ path: PATH, line, why: 'not a row of the problem file, version 1' })),
    ]);
  });

  it('the same file or place in more than one problem file is one entry, in the order of the first one', () => {
    const costs = rowOf({ item: 'costs.pdf' });
    const first = readProblemFile(PATH, [rowOf({}), WHOLE_CHAT, rowOf({})].join('\n'));
    const second = readProblemFile('_runs/2026-12-07T12-06-05.463Z/problems.jsonl', [costs, WHOLE_CHAT, rowOf({ day: '2026-12-07' }), 'bad'].join('\n'));

    const merged = mergeReadings([first, second]);

    expect(merged.files).toEqual([CHAT_FILE, { ...CHAT_FILE, file: 'costs.pdf' }, { ...CHAT_FILE, day: '2026-12-07' }]);
    expect(merged.whole).toEqual([{ sourceKind: 'chats', source: 'Chats', place: 'Budget chat' }]);
    expect(merged.unread).toEqual([{ path: '_runs/2026-12-07T12-06-05.463Z/problems.jsonl', line: 'bad', why: 'not a JSON object' }]);
    expect(mergeReadings([])).toEqual({ files: [], whole: [], unread: [] });
  });

  it('only the problem file of a run folder of the store is a problem file', () => {
    expect(isProblemFile(PATH)).toBe(true);
    expect(isProblemFile('_runs/2026-12-07T10-57-33.400Z/changes.jsonl')).toBe(false);
    expect(isProblemFile('_runs/latest/problems.jsonl')).toBe(false);
    expect(isProblemFile('Chats/_runs/2026-12-07T10-57-33.400Z/problems.jsonl')).toBe(false);
    expect(isProblemFile(`${PATH}.old`)).toBe(false);
  });

  it('each run of ask-marcel-office-sync that ask-marcel starts keeps its run folders for 30 days', () => {
    expect(keepRunsFlags).toEqual(['--keep-runs', '30']);
  });
});
