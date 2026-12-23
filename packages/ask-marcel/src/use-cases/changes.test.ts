import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import type { AccountedPlugin, PluginChange } from '../domain/plugin-receipt.ts';
import type { Plugin } from '../domain/plugin.ts';
import { pluginNameUnsafe } from '../domain/plugin.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { LoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { StoreFakeSeed } from '../test-helpers/store-fake.ts';
import type { Changes, ChangesSummary } from './changes.ts';
import { createChanges } from './changes.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import type { StoreFile } from './ports/store.ts';

const NOW = '2026-11-17T08:00:00.000Z';
const CURSOR = '2026-11-16T08:00:00.000Z';
const WORKSPACE = 'work';
const HOME = 'work/.marcel';
const STORE = 'work/.marcel/store';
const STATE = `${HOME}/state.json`;
const MARKER = `${HOME}/store-sync.json`;
const PRUNE = `${HOME}/store-prune.json`;
const INDEX = `${STORE}/Mailbox/_meta/messages.jsonl`;
const SNAPSHOT = 'state/messages-2026-11-16T08-00-00Z.jsonl';
// The collect of the run started 5 minutes before `changes`: the run folder is named after the collect.
const COLLECT = 'work/collect-output.json';
const COLLECT_TEXT = JSON.stringify({ ok: true, startedAt: '2026-11-17T07:55:00.000Z', sources: [], agentPlugins: [] });
const RUN = `${HOME}/runs/2026-11-17T07-55-00Z`;
const CHANGES_FILE = `${RUN}/changes.jsonl`;
const DIGEST_FILE = `${RUN}/digest.md`;
const NO_ACCESS_FILE = `${RUN}/no-access.json`;
const KNOWN = `${HOME}/no-access-whole.json`;
const INBOX_FILE = `${RUN}/inbox.json`;
const RULES = `${HOME}/memory/folder-rules.md`;

const message = (key: string, fields: Partial<IndexedMessage> = {}): IndexedMessage => ({
  key,
  utc: '2026-11-15T09:00:00Z',
  direction: 'received',
  from: 'Sam Lee',
  subject: `Subject ${key}`,
  folder: 'Inbox',
  flag: '',
  categories: [],
  importance: 'normal',
  note: `Mailbox/threads/${key}/${key}.md`,
  to: [],
  position: '1/1',
  ...fields,
});
const file = (path: string, modifiedAt: string): StoreFile => ({ path, modifiedAt });

const stateOf = (cursor: string): string => JSON.stringify({ cursor, snapshot: SNAPSHOT });
const lastRun = (before: ReadonlyArray<IndexedMessage>, now: ReadonlyArray<IndexedMessage>, files: ReadonlyArray<StoreFile> = []): StoreFakeSeed => ({
  indexes: { [`${HOME}/${SNAPSHOT}`]: before, [INDEX]: now },
  files,
});

type Ran = { readonly result: Awaited<ReturnType<Changes>>; readonly written: Readonly<Record<string, string>>; readonly logger: LoggerFake };

const run = async (
  files: FilesFakeSeed,
  store: StoreFakeSeed,
  collectFile: string = COLLECT,
  plugins: ReadonlyArray<Plugin> = [],
  accounted: ReadonlyArray<AccountedPlugin> = []
): Promise<Ran> => {
  const disk = createFilesFake({ ...files, texts: { [COLLECT]: COLLECT_TEXT, ...files.texts } });
  const logger = createLoggerFake();
  const changes = createChanges({
    files: disk,
    store: createStoreFake(store),
    clock: createClockFake(NOW, 0),
    logger,
    home: HOME,
    storeFolder: STORE,
    workspace: WORKSPACE,
    plugins,
    accounted,
    marker: MARKER,
  });
  return { result: await changes(collectFile), written: disk.written, logger };
};
const rowsOf = (written: Readonly<Record<string, string>>): unknown[] => (written[CHANGES_FILE] ?? '').split('\n').flatMap((line) => (line === '' ? [] : [JSON.parse(line)]));

const summary = (fields: Partial<ChangesSummary>): ChangesSummary => ({
  stamp: '2026-11-17T07-55-00Z',
  baseline: false,
  nothingNew: false,
  since: CURSOR,
  news: 0,
  owner: 0,
  badLines: 0,
  ownWrites: 0,
  extensionBaseline: 0,
  changesFile: CHANGES_FILE,
  digestFile: DIGEST_FILE,
  noAccess: 0,
  noAccessWhole: 0,
  noAccessUnread: 0,
  noAccessGap: false,
  noAccessFile: NO_ACCESS_FILE,
  pruned: 0,
  inboxFile: INBOX_FILE,
  inboxThreads: null,
  pluginsChanged: [],
  alwaysDue: [],
  ...fields,
});

const invalid = (reason: string): Awaited<ReturnType<Changes>> => ({
  ok: false,
  error: { step: 'readState', cause: 'invalid-state', message: `cannot read the cursor in ${STATE}: ${reason}` },
});

const old = message('<a1@mail>');
const fromSam = message('<a2@mail>', { utc: '2026-11-17T07:30:00Z', subject: 'Booking of order 4711 failed', folder: 'Inbox' });

describe('finding what changed since the last good run', () => {
  it('on the first run, with no cursor, the store is the baseline and nothing is news, and since is 2 days before the run for the live sources', async () => {
    const { result, written, logger } = await run({}, { indexes: { [INDEX]: [old, fromSam] }, files: [file('Calendar/2026-11-18-review.md', '2026-11-17T07:00:00Z')] });

    expect(result).toEqual({ ok: true, value: summary({ baseline: true, since: '2026-11-15T08:00:00.000Z' }) });
    expect(written[CHANGES_FILE]).toBe('');
    expect(written[DIGEST_FILE]).toBe('# Changes\n\nFirst run: the store is the baseline. Nothing is news.\n');
    expect(logger.calls).toEqual([
      {
        level: 'info',
        event: 'changes.found',
        meta: { baseline: true, news: 0, owner: 0, pruned: 0, noAccess: 0, noAccessWhole: 0, noAccessUnread: 0, noAccessGap: false, inboxThreads: null },
      },
    ]);
  });

  it('a message from another person that arrived after the cursor is news, with its sender, subject, folder, time and thread note', async () => {
    const { result, written } = await run({ texts: { [STATE]: stateOf(CURSOR) } }, { ...lastRun([old], [old, fromSam]), badLines: 2 });

    expect(result).toEqual({ ok: true, value: summary({ news: 1, badLines: 2 }) });
    expect(rowsOf(written)).toEqual([
      {
        source: 'mail',
        group: 'news',
        kind: 'new',
        key: '<a2@mail>',
        at: '2026-11-17T07:30:00Z',
        from: 'Sam Lee',
        subject: 'Booking of order 4711 failed',
        folder: 'Inbox',
        note: 'Mailbox/threads/<a2@mail>/<a2@mail>.md',
        changes: [],
      },
    ]);
  });

  it('a message that the owner sent, or a draft that the owner saved, after the cursor is an owner change and not news', async () => {
    const reply = message('<s1@mail>', { utc: '2026-11-17T06:00:00Z', direction: 'sent', from: 'Owner', folder: 'Sent Items' });
    const draft = message('<d1@mail>', { utc: '2026-11-17T06:30:00Z', direction: 'draft', from: 'Owner', folder: 'Drafts' });

    const { result, written } = await run({ texts: { [STATE]: stateOf(CURSOR) } }, lastRun([old], [old, reply, draft]));

    expect(result).toEqual({ ok: true, value: summary({ owner: 2 }) });
    expect(rowsOf(written).map((row) => (row as { group: string }).group)).toEqual(['owner', 'owner']);
    expect(rowsOf(written).map((row) => (row as { kind: string }).kind)).toEqual(['new', 'new']);
  });

  it('a message that moved to a different folder, or got a new flag, category or importance, is one change that names the old and the new value', async () => {
    const moved = message('<m1@mail>', { folder: 'Archive', flag: 'open', categories: ['Blue', 'Red'], importance: 'high' });
    const flagged = message('<m2@mail>', { flag: 'complete' });

    const { result, written } = await run(
      { texts: { [STATE]: stateOf(CURSOR) } },
      lastRun([message('<m1@mail>', { categories: ['Blue'] }), message('<m2@mail>', { flag: 'open' }), old], [old, moved, flagged])
    );

    expect(result).toEqual({ ok: true, value: summary({ owner: 2 }) });
    expect(rowsOf(written)).toEqual([
      {
        source: 'mail',
        group: 'owner',
        kind: 'changed',
        key: '<m1@mail>',
        at: '2026-11-15T09:00:00Z',
        from: 'Sam Lee',
        subject: 'Subject <m1@mail>',
        folder: 'Archive',
        note: 'Mailbox/threads/<m1@mail>/<m1@mail>.md',
        changes: [
          { field: 'folder', before: 'Inbox', after: 'Archive' },
          { field: 'flag', before: '', after: 'open' },
          { field: 'categories', before: 'Blue', after: 'Blue, Red' },
          { field: 'importance', before: 'normal', after: 'high' },
        ],
      },
      {
        source: 'mail',
        group: 'owner',
        kind: 'changed',
        key: '<m2@mail>',
        at: '2026-11-15T09:00:00Z',
        from: 'Sam Lee',
        subject: 'Subject <m2@mail>',
        folder: 'Inbox',
        note: 'Mailbox/threads/<m2@mail>/<m2@mail>.md',
        changes: [{ field: 'flag', before: 'open', after: 'complete' }],
      },
    ]);
  });

  it('a message that is no longer in the message index is a removal in the owner changes', async () => {
    const deletedDraft = message('<d2@mail>', { direction: 'draft', from: 'Owner', folder: 'Drafts', subject: 'Re: Booking' });

    const { result, written } = await run({ texts: { [STATE]: stateOf(CURSOR) } }, lastRun([old, deletedDraft], [old]));

    expect(result).toEqual({ ok: true, value: summary({ owner: 1 }) });
    expect(rowsOf(written)).toEqual([
      {
        source: 'mail',
        group: 'owner',
        kind: 'removed',
        key: '<d2@mail>',
        at: '2026-11-15T09:00:00Z',
        from: 'Owner',
        subject: 'Re: Booking',
        folder: 'Drafts',
        note: 'Mailbox/threads/<d2@mail>/<d2@mail>.md',
        changes: [],
      },
    ]);
  });

  it('the mails that leave Deleted Items for good are one count and no owner change; a mail deleted from the Inbox is still one', async () => {
    const inBin = (key: string): IndexedMessage => message(key, { folder: 'Deleted Items' });
    const gone = message('<g1@mail>', { subject: 'Offer, deleted for good' });
    const moved = message('<g2@mail>', { subject: 'Offer, deleted' });
    const setting = JSON.stringify({ days: 30, keepFolders: [] });
    const oldInBin = message('<g3@mail>', { folder: 'Deleted Items', utc: '2026-10-10T09:00:00Z' });
    const now = [old, { ...moved, folder: 'Deleted Items' }, inBin('<b3@mail>')];
    const texts = { [STATE]: stateOf(CURSOR) };

    const both = await run({ texts }, lastRun([old, gone, moved, inBin('<b1@mail>'), inBin('<b2@mail>'), inBin('<b3@mail>')], now));
    const onlyBin = await run({ texts }, lastRun([old, inBin('<b1@mail>')], [old]));
    const alsoPruned = await run({ texts: { ...texts, [PRUNE]: setting } }, lastRun([old, inBin('<b1@mail>'), oldInBin], [old]));

    expect(both.result).toEqual({ ok: true, value: summary({ owner: 2, emptied: 2 }) });
    expect(rowsOf(both.written)).toMatchObject([
      { group: 'owner', kind: 'changed', key: '<g2@mail>', changes: [{ field: 'folder', before: 'Inbox', after: 'Deleted Items' }] },
      { group: 'owner', kind: 'removed', key: '<g1@mail>', folder: 'Inbox' },
    ]);
    expect(rowsOf(both.written)).toHaveLength(2);
    expect(both.written[DIGEST_FILE]).toContain(
      "Owner's changes: 2.\n\nMails that left Deleted Items for good: 2. The owner deleted them before, so they are no change to learn from.\n\n## Owner's changes\n"
    );
    // Emptying Deleted Items alone is nothing new.
    expect(onlyBin.result).toEqual({ ok: true, value: summary({ nothingNew: true, emptied: 1 }) });
    // A mail older than the size limit counts one time, as pruned.
    expect(alsoPruned.result).toEqual({ ok: true, value: summary({ nothingNew: true, pruned: 1, emptied: 1 }) });
  });

  it('a file of the store with a date after the cursor is news with its path and date, and the archive, the indexes, the board of a plan, the report, the dot files and the research items of Picked are not', async () => {
    const after = '2026-11-17T07:00:00Z';
    const files = [
      file('SharePoint sites/ACME/Roadmap.pptx.md', after),
      file('Teams/Ops/General/2026-11-17-post.md', '2026-11-16T09:00:00Z'),
      file('Calendar/2026-11-18-review.md', CURSOR),
      file('SharePoint sites/ACME/Roadmap.pptx.pdf', after),
      file('Mailbox/threads/a2/a2.md', after),
      file('_archive/2026-11-17/Teams/old-post.md', after),
      file('Teams/Ops/_meta/posts.md', after),
      file('SharePoint sites/ACME/_inline/image.md', after),
      file('.cache/state.md', after),
      file('_sync-report.md', after),
      file('Calendar/_index.md', after),
      // ask-marcel-office-sync writes the board of a plan again when a prune deletes a done task: the note of a task is the news.
      file('Planner/Plan one/_board.md', after),
      // ask-marcel-office-sync get writes the items that the researcher reads into Picked/: research output, not a source.
      file('Picked/Order 4711 failed.md', after),
      file('Picked/Contracts/Frame contract.docx.md', after),
    ];

    const { result, written } = await run({ texts: { [STATE]: stateOf(CURSOR) } }, lastRun([old], [old], files));

    expect(result).toEqual({ ok: true, value: summary({ news: 2 }) });
    expect(rowsOf(written)).toEqual([
      { source: 'file', group: 'news', kind: 'changed', path: 'SharePoint sites/ACME/Roadmap.pptx.md', at: after },
      { source: 'file', group: 'news', kind: 'changed', path: 'Teams/Ops/General/2026-11-17-post.md', at: '2026-11-16T09:00:00Z' },
    ]);
  });

  it('when the cursor is days old, after a holiday, changes gives every change after the cursor, and the digest groups the changes by day', async () => {
    const longAgo = '2026-11-10T08:00:00.000Z';
    const olderMail = message('<o1@mail>', { utc: '2026-11-12T10:00:00Z' });
    const recentMail = message('<r1@mail>', { utc: '2026-11-16T12:00:00Z' });
    const archived = message('<a1@mail>', { folder: 'Archive' });
    const files = [
      file('Teams/Ops/General/old.md', '2026-11-11T10:00:00Z'),
      file('Teams/Ops/General/edge.md', '2026-11-15T08:00:00.000Z'),
      file('Teams/Ops/General/new.md', '2026-11-17T07:00:00Z'),
    ];

    const { result, written } = await run({ texts: { [STATE]: stateOf(longAgo) } }, lastRun([old], [archived, olderMail, recentMail], files));

    expect(result).toEqual({ ok: true, value: summary({ since: longAgo, news: 5, owner: 1 }) });
    expect(rowsOf(written).map((row) => (row as { key?: string; path?: string }).key ?? (row as { path: string }).path)).toEqual([
      '<a1@mail>',
      '<o1@mail>',
      '<r1@mail>',
      'Teams/Ops/General/old.md',
      'Teams/Ops/General/edge.md',
      'Teams/Ops/General/new.md',
    ]);
    const headings = (written[DIGEST_FILE] ?? '').split('\n').filter((line) => line.startsWith('#'));
    expect(headings).toEqual([
      `# Changes since ${longAgo}`,
      '## News',
      '### 2026-11-11',
      '### 2026-11-12',
      '### 2026-11-15',
      '### 2026-11-16',
      '### 2026-11-17',
      "## Owner's changes",
      '### 2026-11-15',
    ]);
  });

  it('when nothing changed after the cursor, changes answers nothing new, so that the skill stops the run with no plan', async () => {
    const { result, written, logger } = await run({ texts: { [STATE]: stateOf(CURSOR) } }, lastRun([old], [old], [file('Calendar/2026-11-18-review.md', '2026-11-15T07:00:00Z')]));

    expect(result).toEqual({ ok: true, value: summary({ nothingNew: true }) });
    expect(written[CHANGES_FILE]).toBe('');
    expect(written[DIGEST_FILE]).toBe(`# Changes since ${CURSOR}\n\nNews: 0. Owner's changes: 0.\n\nNothing new.\n`);
    expect(logger.calls).toEqual([
      {
        level: 'info',
        event: 'changes.found',
        meta: { baseline: false, news: 0, owner: 0, pruned: 0, noAccess: 0, noAccessWhole: 0, noAccessUnread: 0, noAccessGap: false, inboxThreads: null },
      },
    ]);
  });

  it('changes writes one row for each change in changes.jsonl, and a digest with the counts and one line for each row', async () => {
    const moved = message('<a1@mail>', { folder: 'Archive', flag: 'open' });
    const reply = message('<s1@mail>', { utc: '2026-11-17T06:00:00Z', direction: 'sent', from: 'Owner', folder: 'Sent Items', subject: 'Re: Booking' });

    const { result, written } = await run(
      { texts: { [STATE]: stateOf(CURSOR) } },
      lastRun([old], [moved, fromSam, reply], [file('SharePoint sites/ACME/Roadmap.pptx.md', '2026-11-17T07:00:00Z')])
    );

    expect(result).toEqual({ ok: true, value: summary({ news: 2, owner: 2 }) });
    expect(written[CHANGES_FILE]?.split('\n')).toHaveLength(5);
    expect(written[CHANGES_FILE]?.endsWith('}\n')).toBe(true);
    expect(written[DIGEST_FILE]).toBe(
      [
        `# Changes since ${CURSOR}`,
        '',
        "News: 2. Owner's changes: 2.",
        '',
        '## News',
        '',
        '### 2026-11-17',
        '',
        '- 2026-11-17T07:30:00Z new mail from Sam Lee: "Booking of order 4711 failed" in Inbox. Thread: Mailbox/threads/<a2@mail>/<a2@mail>.md',
        '- 2026-11-17T07:00:00Z changed file: SharePoint sites/ACME/Roadmap.pptx.md',
        '',
        "## Owner's changes",
        '',
        '### 2026-11-15',
        '',
        '- 2026-11-15T09:00:00Z changed mail from Sam Lee: "Subject <a1@mail>" in Archive, folder "Inbox" to "Archive", flag "" to "open". Thread: Mailbox/threads/<a1@mail>/<a1@mail>.md',
        '',
        '### 2026-11-17',
        '',
        '- 2026-11-17T06:00:00Z new mail from Owner: "Re: Booking" in Sent Items. Thread: Mailbox/threads/<s1@mail>/<s1@mail>.md',
        '',
      ].join('\n')
    );
  });

  it('a store with no message index stops changes with the reason, and nothing is written', async () => {
    const { result, written } = await run({ texts: { [STATE]: stateOf(CURSOR) } }, { indexes: {} });

    expect(result).toEqual({ ok: false, error: { step: 'readMessageIndex', cause: 'not-found', message: `no message index in the store (no such path: ${INDEX})` } });
    expect(written).toEqual({});
  });

  it('a state file that cannot be read as a cursor, or that names a snapshot that is not there, stops changes and names the file', async () => {
    const stopsWith = async (state: string, store: StoreFakeSeed = lastRun([old], [old])): Promise<unknown> => {
      const ran = await run({ texts: { [STATE]: state } }, store);
      return ran.result;
    };

    expect(await stopsWith('{ cursor: yesterday')).toEqual(invalid('no cursor time'));
    expect(await stopsWith('null')).toEqual(invalid('no cursor time'));
    expect(await stopsWith(JSON.stringify({ cursor: 'yesterday', snapshot: SNAPSHOT }))).toEqual(invalid('no cursor time'));
    expect(await stopsWith(JSON.stringify({ cursor: CURSOR, snapshot: '../../secrets/messages.jsonl' }))).toEqual(invalid('no snapshot path under state/'));
    expect(await stopsWith(JSON.stringify({ cursor: CURSOR, snapshot: `x${SNAPSHOT}` }))).toEqual(invalid('no snapshot path under state/'));
    expect(await stopsWith(JSON.stringify({ cursor: CURSOR, snapshot: `${SNAPSHOT}.old` }))).toEqual(invalid('no snapshot path under state/'));
    expect(await stopsWith(JSON.stringify({ cursor: [CURSOR], snapshot: SNAPSHOT }))).toEqual(invalid('no cursor time'));
    expect(await stopsWith(JSON.stringify({ cursor: CURSOR, snapshot: [SNAPSHOT] }))).toEqual(invalid('no snapshot path under state/'));
    const unreadable = await run({ texts: { [STATE]: stateOf(CURSOR) }, failReadAt: [STATE] }, lastRun([old], [old]));
    expect(unreadable.result).toEqual(invalid(`cannot read ${STATE}`));
    expect(await stopsWith(stateOf(CURSOR), { indexes: { [INDEX]: [old] } })).toEqual({
      ok: false,
      error: { step: 'readSnapshot', cause: 'not-found', message: `no snapshot of the last run (no such path: ${HOME}/${SNAPSHOT})` },
    });
  });

  it('when the store cannot be listed, a file of the run cannot be written or the collect file is not there, changes stops with the file error', async () => {
    const state = { [STATE]: stateOf(CURSOR) };

    const noListing = await run({ texts: state }, { ...lastRun([old], [old]), failListWith: { kind: 'read-failed', path: STORE, message: 'access denied' } });

    expect(noListing.result).toEqual({ ok: false, error: { step: 'listStoreFiles', cause: 'read-failed', message: 'access denied' } });
    expect(noListing.written).toEqual({});

    const noDigest = await run({ texts: state, failWriteAt: [DIGEST_FILE] }, lastRun([old], [old]));

    expect(noDigest.result).toEqual({ ok: false, error: { step: 'writeChanges', cause: 'write-failed', message: `cannot write ${DIGEST_FILE}` } });

    const noAccessFile = await run({ texts: state, failWriteAt: [NO_ACCESS_FILE] }, lastRun([old], [old]));

    expect(noAccessFile.result).toEqual({ ok: false, error: { step: 'writeChanges', cause: 'write-failed', message: `cannot write ${NO_ACCESS_FILE}` } });

    const noKnown = await run({ texts: state, failWriteAt: [KNOWN] }, lastRun([old], [old]));

    expect(noKnown.result).toEqual({ ok: false, error: { step: 'writeChanges', cause: 'write-failed', message: `cannot write ${KNOWN}` } });

    const noCollect = await run({ texts: state }, lastRun([old], [old]), 'work/absent.json');

    expect(noCollect.result).toEqual({ ok: false, error: { step: 'readCollect', cause: 'not-found', message: 'no such path: work/absent.json' } });
    expect(noCollect.written).toEqual({});
  });

  it('changes drops each change that the write log names, so that a move or a draft that the skill made is not an owner change', async () => {
    const draft = message('<d7@mail>', { utc: '2026-11-17T06:10:00Z', direction: 'draft', from: 'Owner', folder: 'Drafts' });
    const reply = message('<s1@mail>', { utc: '2026-11-17T06:00:00Z', direction: 'sent', from: 'Owner', folder: 'Sent Items' });
    const before = [old, message('<m9@mail>')];
    const now = [message('<a1@mail>', { folder: 'Archive' }), message('<m9@mail>', { folder: 'Archive' }), draft, reply];
    const files = [file('SharePoint sites/ACME/Roadmap.pptx.md', '2026-11-17T07:00:00Z'), file('To Do/Tasks/Call Robin.md', '2026-11-17T06:20:00Z')];
    const log = [
      JSON.stringify({ at: '2026-11-16T09:15:00Z', kind: 'mail-moved', key: '<a1@mail>', folder: 'Archive' }),
      JSON.stringify({ at: '2026-11-16T09:16:00Z', kind: 'draft-created', key: '<d7@mail>' }),
      JSON.stringify({ at: '2026-11-16T09:17:00Z', kind: 'task-added', path: 'To Do/Tasks/Call Robin.md' }),
      JSON.stringify({ at: '2026-11-15T09:00:00Z', kind: 'mail-moved', key: '<m9@mail>', folder: 'Archive' }),
      JSON.stringify({ at: CURSOR, kind: 'mail-moved', key: '<m9@mail>', folder: 'Archive' }),
      'not a write line',
      JSON.stringify({ kind: 'mail-moved', key: '<s1@mail>' }),
      '',
    ].join('\n');

    const { result, written } = await run({ texts: { [STATE]: stateOf(CURSOR), [`${HOME}/writes.jsonl`]: log } }, lastRun(before, now, files));

    expect(result).toEqual({ ok: true, value: summary({ news: 1, owner: 2, ownWrites: 3 }) });
    expect(rowsOf(written).map((row) => (row as { key?: string; path?: string }).key ?? (row as { path: string }).path)).toEqual([
      '<m9@mail>',
      '<s1@mail>',
      'SharePoint sites/ACME/Roadmap.pptx.md',
    ]);
  });

  it('a file in the output folder of a script plugin that is newer than the cursor is news of that plugin, and nothing new means no mail, no store file and no plugin file', async () => {
    const script = (name: string, output: string | undefined): Plugin => ({
      name: pluginNameUnsafe(name),
      kind: 'script',
      rules: '',
      run: `bun ${name}.ts`,
      output,
    });
    const transcripts: Plugin = { name: pluginNameUnsafe('transcripts'), kind: 'agent', rules: '' };
    const plugins = [script('tickets', 'data/tickets'), script('commits', 'D:/kb/git-daily-summaries'), script('alerts', undefined), script('gone', 'data/gone'), transcripts];
    const outputs = {
      'work/data/tickets': [file('2026-11-17/open.json', '2026-11-17T07:00:00Z'), file('2026-11-15/open.json', '2026-11-15T07:00:00Z'), file('2026-11-16/at-cursor.json', CURSOR)],
      'D:/kb/git-daily-summaries': [file('2026-11-16/summary.md', '2026-11-16T09:00:00Z')],
    };
    // The store has a note after the cursor too: an output folder is never read as the store.
    const store = { ...lastRun([old], [old], [file('Calendar/2026-11-17-review.md', '2026-11-17T06:00:00Z')]), outputs, missingFolders: ['work/data/gone'] };

    const { result, written } = await run({ texts: { [STATE]: stateOf(CURSOR) } }, store, COLLECT, plugins);

    expect(result).toEqual({ ok: true, value: summary({ news: 3 }) });
    expect(rowsOf(written)).toEqual([
      { source: 'file', group: 'news', kind: 'changed', path: 'Calendar/2026-11-17-review.md', at: '2026-11-17T06:00:00Z' },
      { source: 'plugin', group: 'news', kind: 'changed', plugin: 'tickets', path: '2026-11-17/open.json', at: '2026-11-17T07:00:00Z' },
      { source: 'plugin', group: 'news', kind: 'changed', plugin: 'commits', path: '2026-11-16/summary.md', at: '2026-11-16T09:00:00Z' },
    ]);
    expect(written[DIGEST_FILE]).toContain('- 2026-11-17T07:00:00Z new output of tickets: 2026-11-17/open.json');

    const quiet = await run(
      { texts: { [STATE]: stateOf(CURSOR) } },
      { ...lastRun([old], [old]), outputs: { 'work/data/tickets': [file('2026-11-15/open.json', '2026-11-15T07:00:00Z')] } },
      COLLECT,
      plugins
    );

    expect(quiet.result).toEqual({ ok: true, value: summary({ nothingNew: true }) });
  });

  it('after a store sync that extended the store, what it added is a baseline one time, and the rest is news', async () => {
    const extension: StoreSync = {
      pid: 4242,
      startedAt: '2026-11-16T09:00:00.000Z',
      window: { since: '2026-11-02' },
      sources: ['--mailbox', '--calendar', '--chats', 'all', '--teams', 'all'],
      background: true,
      earlier: { firstDay: '2026-11-14', sources: ['Mailbox', 'Calendar', 'Chats', 'To Do/Tasks'] },
      end: { endedAt: '2026-11-16T12:00:00.000Z', ok: true, exitCode: 0, lastLine: 'done' },
    };
    const olderMail = message('<old1@mail>', { utc: '2026-11-05T09:00:00Z' });
    const olderSent = message('<old2@mail>', { utc: '2026-11-06T09:00:00Z', direction: 'sent' });
    const at = '2026-11-16T10:00:00Z';
    const files = [
      file('Chats/Budget/2026-11-10.md', at),
      file('Chats/Budget/2026-11-16.md', at),
      file('Calendar/2026-11-03/Review.md', at),
      file('Calendar/2026-11-20/Planning.md', at),
      file('Teams/Operations/General/Kick-off.md', at),
      file('To Do/Tasks/Call Sam.md', at),
    ];
    const store = lastRun([old], [old, olderMail, olderSent, fromSam], files);
    const runWith = async (sync: StoreSync): Promise<Ran> => run({ texts: { [STATE]: stateOf(CURSOR), [MARKER]: JSON.stringify(sync) } }, store);

    const extended = await runWith(extension);

    expect(extended.result).toEqual({ ok: true, value: summary({ news: 4, extensionBaseline: 5 }) });
    const news = rowsOf(extended.written).map((row) => (row as { readonly path?: string; readonly key?: string }).path ?? (row as { readonly key: string }).key);
    expect(news).toEqual(['<a2@mail>', 'Chats/Budget/2026-11-16.md', 'Calendar/2026-11-20/Planning.md', 'To Do/Tasks/Call Sam.md']);

    // While the sync still runs, the same rule holds.
    const stillRunning = await runWith({ ...extension, end: null });
    expect(stillRunning.result).toEqual({ ok: true, value: summary({ news: 4, extensionBaseline: 5 }) });
    // A sync that a run before already used (it ended before the cursor) is no baseline again.
    const used = await runWith({ ...extension, startedAt: '2026-11-15T09:00:00.000Z', end: { endedAt: '2026-11-15T12:00:00.000Z', ok: true, exitCode: 0, lastLine: 'done' } });
    expect(used.result).toEqual({ ok: true, value: summary({ news: 8, owner: 1 }) });
    // A move of an older message is an owner change, and a file of a plugin is news: the extension adds neither.
    const olderMoved = message('<old3@mail>', { utc: '2026-11-04T09:00:00Z' });
    const tickets: Plugin = { name: pluginNameUnsafe('tickets'), kind: 'script', rules: '', run: 'bun tickets.ts', output: 'data/tickets' };
    const withPlugin = { ...lastRun([olderMoved], [{ ...olderMoved, folder: 'Archive' }]), outputs: { 'work/data/tickets': [file('2026-11-01/open.json', at)] } };
    const kept = await run({ texts: { [STATE]: stateOf(CURSOR), [MARKER]: JSON.stringify(extension) } }, withPlugin, COLLECT, [tickets]);
    expect(kept.result).toEqual({ ok: true, value: summary({ news: 1, owner: 1 }) });
    // A first sync of a new store extends nothing.
    const firstSync = await runWith({ ...extension, earlier: null });
    expect(firstSync.result).toEqual({ ok: true, value: summary({ news: 8, owner: 1 }) });
  });

  it('changes writes the files with no access and the new full chats of the problem files since the last run (each one at the first run), and the counts', async () => {
    const problems = '_runs/2026-11-17T07-50-00.000Z/problems.jsonl';
    const older = '_runs/2026-11-15T09-00-00.000Z/problems.jsonl';
    const row = (fields: Readonly<Record<string, unknown>>): string =>
      JSON.stringify({
        version: 1,
        run: '2026-11-17T07:50:00.000Z',
        source_kind: 'chats',
        source: 'Chats',
        list: 'no-access',
        place: 'Project chat',
        day: '2026-11-17',
        item: 'plan.xlsx',
        kind: 'accessDenied',
        message: 'no access',
        message_id: '1731830000000',
        url: 'https://example.com/plan',
        ...fields,
      });
    const chat = row({ day: null, item: 'Project chat', message_id: null, url: null });
    const store = lastRun([old], [old], [file(problems, '2026-11-17T07:56:00Z'), file(older, '2026-11-15T09:05:00Z')]);
    const texts = { [`${STORE}/${problems}`]: [row({}), chat].join('\n'), [`${STORE}/${older}`]: [row({ day: '2026-11-15', item: 'costs.pdf' }), chat, 'bad'].join('\n') };
    const plan = { sourceKind: 'chats', source: 'Chats', place: 'Project chat', day: '2026-11-17', file: 'plan.xlsx', messageId: '1731830000000', url: 'https://example.com/plan' };
    const whole = { sourceKind: 'chats', source: 'Chats', place: 'Project chat' };
    // The chat was shown by a run before the cursor.
    const known = JSON.stringify({ places: [{ ...whole, firstSeen: '2026-11-15T09:05:00.000Z', lastSeen: '2026-11-15T09:05:00.000Z' }] });

    const first = await run({ texts }, store);
    const next = await run({ texts: { ...texts, [STATE]: stateOf(CURSOR), [KNOWN]: known } }, store);

    expect(first.result).toEqual({ ok: true, value: summary({ baseline: true, since: '2026-11-15T08:00:00.000Z', noAccess: 2, noAccessWhole: 1, noAccessUnread: 1 }) });
    expect(JSON.parse(first.written[NO_ACCESS_FILE] ?? '')).toEqual({
      files: [{ ...plan, day: '2026-11-15', file: 'costs.pdf' }, plan],
      whole: [whole],
      unread: [{ path: older, line: 'bad', why: 'not a JSON object' }],
      gap: false,
    });
    // The time of the collect of the run is the time the chat was seen.
    expect(JSON.parse(first.written[KNOWN] ?? '')).toEqual({ places: [{ ...whole, firstSeen: '2026-11-17T07:55:00.000Z', lastSeen: '2026-11-17T07:55:00.000Z' }] });
    // A problem file is not news, and a file with no access does not make a run with nothing new go on.
    expect(next.result).toEqual({ ok: true, value: summary({ nothingNew: true, noAccess: 1 }) });
    expect(next.written[NO_ACCESS_FILE]).toBe(`${JSON.stringify({ files: [plan], whole: [], unread: [], gap: false }, null, 2)}\n`);
    expect(JSON.parse(next.written[KNOWN] ?? '')).toEqual({ places: [{ ...whole, firstSeen: '2026-11-15T09:05:00.000Z', lastSeen: '2026-11-17T07:55:00.000Z' }] });
    expect(next.logger.calls).toEqual([
      {
        level: 'info',
        event: 'changes.found',
        meta: { baseline: false, news: 0, owner: 0, pruned: 0, noAccess: 1, noAccessWhole: 0, noAccessUnread: 0, noAccessGap: false, inboxThreads: null },
      },
    ]);
  });

  it('a cursor older than the 30 days that ask-marcel-office-sync keeps the run folders says that the list of files with no access can miss some', async () => {
    const late = '2026-10-18T07:59:59.000Z';

    const ran = await run({ texts: { [STATE]: stateOf(late) } }, lastRun([old], [old]));

    expect(ran.result).toEqual({ ok: true, value: summary({ since: late, nothingNew: true, noAccessGap: true }) });
  });

  it('a mail that left the index and is older than the prune limit was pruned: it is counted, and it is not an owner change or news', async () => {
    // The limit: 30 days before the run, with one day of margin, so 2026-10-19T08:00Z. ask-marcel-office-sync counts whole days in the time zone of the store.
    const setting = JSON.stringify({ days: 30, keepFolders: ['Waiting'] });
    const pruned = message('<p1@mail>', { utc: '2026-10-10T09:00:00Z', subject: 'Old offer' });
    const atMargin = message('<p2@mail>', { utc: '2026-10-19T07:00:00Z', subject: 'Old offer, the last reply' });
    const deletedDraft = message('<d2@mail>', { direction: 'draft', from: 'Owner', folder: 'Drafts', subject: 'Re: Booking' });
    const store = lastRun([old, pruned, atMargin, deletedDraft], [old]);

    const withLimit = await run({ texts: { [STATE]: stateOf(CURSOR), [PRUNE]: setting } }, store);
    const onlyPruned = await run({ texts: { [STATE]: stateOf(CURSOR), [PRUNE]: setting } }, lastRun([old, pruned], [old]));
    const noLimit = await run({ texts: { [STATE]: stateOf(CURSOR) } }, store);

    expect(withLimit.result).toEqual({ ok: true, value: summary({ owner: 1, pruned: 2 }) });
    expect(rowsOf(withLimit.written).map((row) => (row as { key: string }).key)).toEqual(['<d2@mail>']);
    expect(withLimit.logger.calls).toEqual([
      {
        level: 'info',
        event: 'changes.found',
        meta: { baseline: false, news: 0, owner: 1, pruned: 2, noAccess: 0, noAccessWhole: 0, noAccessUnread: 0, noAccessGap: false, inboxThreads: null },
      },
    ]);
    // A prune alone is not news: the run stops with no plan.
    expect(onlyPruned.result).toEqual({ ok: true, value: summary({ nothingNew: true, pruned: 1 }) });
    // With no limit, ask-marcel-office-sync prunes nothing, so each removal is the owner's.
    expect(noLimit.result).toEqual({ ok: true, value: summary({ owner: 3 }) });
  });

  it('a prune setting that cannot be read stops changes: with no limit, a pruned mail would look like an owner change', async () => {
    const bad = await run({ texts: { [STATE]: stateOf(CURSOR), [PRUNE]: JSON.stringify({ days: 0, keepFolders: [] }) } }, lastRun([old], [old]));
    const folders = await run({ texts: { [STATE]: stateOf(CURSOR), [PRUNE]: JSON.stringify({ days: 30, keepFolders: ['Waiting', ''] }) } }, lastRun([old], [old]));
    const unread = await run({ texts: { [STATE]: stateOf(CURSOR) }, failReadAt: [PRUNE] }, lastRun([old], [old]));

    const stop = (reason: string): Awaited<ReturnType<Changes>> => ({
      ok: false,
      error: { step: 'readPruneSetting', cause: 'invalid-setting', message: `cannot read the prune setting in ${PRUNE}: ${reason}` },
    });
    expect(bad.result).toEqual(stop('days must be a whole number from 1 to 36500'));
    for (const days of ['30', 36_501, 2.5]) {
      const refused = await run({ texts: { [STATE]: stateOf(CURSOR), [PRUNE]: JSON.stringify({ days, keepFolders: [] }) } }, lastRun([old], [old]));
      expect(refused.result).toEqual(stop('days must be a whole number from 1 to 36500'));
    }
    // A kept folder of spaces only names no folder.
    for (const keepFolders of ['Waiting', [3], [' '.repeat(3)]]) {
      const refused = await run({ texts: { [STATE]: stateOf(CURSOR), [PRUNE]: JSON.stringify({ days: 30, keepFolders }) } }, lastRun([old], [old]));
      expect(refused.result).toEqual(stop('keepFolders must be a list of folder names'));
    }
    for (const days of [1, 36_500]) {
      const kept = await run({ texts: { [STATE]: stateOf(CURSOR), [PRUNE]: JSON.stringify({ days }) } }, lastRun([old], [old]));
      expect(kept.result.ok).toBe(true);
    }
    expect(folders.result).toEqual(stop('keepFolders must be a list of folder names'));
    expect(unread.result).toEqual({ ok: false, error: { step: 'readPruneSetting', cause: 'read-failed', message: `cannot read ${PRUNE}` } });
    expect(bad.written).toEqual({});
  });

  it('C10 and C11: changes writes the Inbox threads of the folders with the role inbox at the end of the collect', async () => {
    const collect = JSON.stringify({ ok: true, startedAt: '2026-11-17T07:55:00.000Z', endedAt: '2026-11-17T07:58:00.000Z', sources: [], agentPlugins: [] });
    const rules = '| Folder | Role |\n|---|---|\n| Inbox | inbox |\n| Shared in | inbox |\n| Waiting | waiting for others |\n';
    const index = [
      message('<i1@mail>', { note: 'Mailbox/a.md', utc: '2026-11-16T09:00:00Z' }),
      message('<i2@mail>', { note: 'Mailbox/a.md', folder: 'Sent Items', direction: 'sent', subject: 'Re: A', utc: '2026-11-16T10:00:00Z' }),
      message('<i3@mail>', { note: 'Mailbox/b.md', folder: 'Shared in', subject: 'B', utc: '2026-11-16T11:00:00Z' }),
      message('<i4@mail>', { note: 'Mailbox/c.md', folder: '', subject: 'No folder' }),
      message('<i5@mail>', { note: 'Mailbox/d.md', folder: 'Waiting', subject: 'Waits' }),
    ];
    const { result, written, logger } = await run({ texts: { [STATE]: stateOf(CURSOR), [RULES]: rules, [COLLECT]: collect } }, lastRun(index, index));

    expect(result).toEqual({ ok: true, value: summary({ nothingNew: true, inboxThreads: 2 }) });
    expect(JSON.parse(written[INBOX_FILE] ?? '')).toEqual({
      at: '2026-11-17T07:58:00.000Z',
      folders: ['Inbox', 'Shared in'],
      threads: [
        { note: 'Mailbox/b.md', subject: 'B', last: '2026-11-16T11:00:00Z' },
        { note: 'Mailbox/a.md', subject: 'Re: A', last: '2026-11-16T10:00:00Z' },
      ],
    });
    expect(logger.calls[0]?.meta).toMatchObject({ inboxThreads: 2 });
  });

  it('C9: with no folder with the role inbox, the Inbox list has no folder and no thread, and the count is null', async () => {
    const { result, written } = await run({ texts: { [RULES]: '| Folder | Role |\n|---|---|\n| Waiting | waiting for others |\n' } }, { indexes: { [INDEX]: [old] } });

    expect(result).toMatchObject({ ok: true, value: { baseline: true, inboxThreads: null, inboxFile: INBOX_FILE } });
    expect(JSON.parse(written[INBOX_FILE] ?? '')).toMatchObject({ folders: [], threads: [] });
  });

  it('a mail that left the index exactly at the limit is a removal of the owner, not a prune', async () => {
    const atLimit = message('<p3@mail>', { utc: '2026-10-19T08:00:00.000Z' });

    const { result } = await run({ texts: { [STATE]: stateOf(CURSOR), [PRUNE]: JSON.stringify({ days: 30, keepFolders: [] }) } }, lastRun([old, atLimit], [old]));

    expect(result).toEqual({ ok: true, value: summary({ owner: 1, pruned: 0 }) });
  });

  it('P5, P9 and P16: changes names each rule or agent plugin that is new, changed or removed since the last receipt, and the digest starts with them', async () => {
    const last = {
      at: CURSOR,
      noReceipt: null,
      plugins: [
        { name: 'plan-copy', hash: 'aaaaaaaaaaaa' },
        { name: 'old-rule', hash: 'cccccccccccc' },
      ],
      entries: [],
    };
    const now: ReadonlyArray<AccountedPlugin> = [
      { name: 'plan-copy', hash: 'bbbbbbbbbbbb', always: true },
      { name: 'team-goals', hash: 'dddddddddddd', always: false },
    ];
    const texts = { [STATE]: stateOf(CURSOR), [`${HOME}/plugins-applied.json`]: JSON.stringify(last) };

    const { result, written } = await run({ texts }, lastRun([old], [old]), COLLECT, [], now);

    const pluginsChanged: ReadonlyArray<PluginChange> = [
      { name: 'old-rule', change: 'removed' },
      { name: 'plan-copy', change: 'changed' },
      { name: 'team-goals', change: 'new' },
    ];
    expect(result).toEqual({ ok: true, value: summary({ nothingNew: true, pluginsChanged, alwaysDue: ['plan-copy'] }) });
    expect(written[DIGEST_FILE]).toBe(
      `# Changes since ${CURSOR}\n\n## Plugins changed since the last run: read them again\n\n- old-rule: removed\n- plan-copy: changed\n- team-goals: new\n\nNews: 0. Owner's changes: 0.\n\nNothing new.\n`
    );
    expect(JSON.parse(written[`${RUN}/changes-summary.json`] ?? '')).toEqual(summary({ nothingNew: true, pluginsChanged, alwaysDue: ['plan-copy'] }));

    // P9: with no last receipt (the first run after the update), no plugin is new: a baseline.
    const first = await run({ texts: { [STATE]: stateOf(CURSOR) } }, lastRun([old], [old]), COLLECT, [], now);
    expect(first.result).toEqual({ ok: true, value: summary({ nothingNew: true, alwaysDue: ['plan-copy'] }) });
    expect(first.written[DIGEST_FILE]).not.toContain('Plugins changed');
  });
});
