import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { LoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { IndexedMessage } from '../domain/message-index.ts';
import { createPlan } from './plan.ts';

// Tuesday 2026-12-08, 10:00 in Asia/Singapore.
const NOW = '2026-12-08T02:00:00.000Z';
const WORK = 'work';
const HOME = 'work/.auto-chef';
const STORE = 'store';
const RUN = `${HOME}/runs/2026-12-08T01-55-00Z`;
const COLLECT = `${RUN}/collect.json`;
const TEXT = `${RUN}/plan-text.json`;
const PLAN = `${WORK}/auto-chef-plan-2026-12-07.md`;
const BEFORE = `${RUN}/plan-before.md`;
const MOVES = `${RUN}/moves.json`;
const INDEX = `${STORE}/Mailbox/_meta/messages.jsonl`;

const COLLECT_TEXT = JSON.stringify({
  ok: true,
  startedAt: '2026-12-08T01:55:00.000Z',
  endedAt: '2026-12-08T01:58:00.000Z',
  storeBusy: false,
  sources: [
    { source: 'decant', status: 'done', seconds: 40 },
    { source: 'tickets', status: 'failed', seconds: 1, reason: 'exit code 1' },
  ],
  agentPlugins: [],
});
const BOOK = JSON.stringify({
  nextId: 2,
  items: [
    {
      id: 1,
      kind: 'action',
      state: 'open',
      title: 'Reply on the offer',
      due: '2026-12-08',
      who: null,
      keys: { thread: 'CONV-1' },
      links: {},
      since: NOW,
      updated: NOW,
      closed: null,
      why: null,
    },
  ],
});
const AGENDA = [
  '{"event_id":"E1","start":"2026-12-08T08:00:00Z","end":"2026-12-08T08:30:00Z","subject":"Weekly review","my_response":"accepted","cancelled":false}',
  'not a row',
].join('\n');
const PROFILE = '## Time\n- Time zone: Singapore Standard Time, Singapore, UTC+8 (owner, 2026-12-03). Use it for all plan times.\n';

const SEED: Readonly<Record<string, string>> = {
  [COLLECT]: COLLECT_TEXT,
  [TEXT]: JSON.stringify({ summary: 'A day of reviews.' }),
  [`${HOME}/items.json`]: BOOK,
  [`${HOME}/memory/profile.md`]: PROFILE,
  [`${STORE}/.decant.json`]: JSON.stringify({ timezone: 'Asia/Singapore' }),
  [`${STORE}/Calendar/_agenda.jsonl`]: AGENDA,
  [`${RUN}/no-access.json`]: JSON.stringify({ files: [{ path: 'a' }], unread: [] }),
};

const RULES_PATH = `${HOME}/memory/folder-rules.md`;
const INBOX_PATH = `${RUN}/inbox.json`;
const THREAD = { subject: 'S', last: '2026-12-08T01:00:00Z' };
const CLEAN_UP_FILES: Readonly<Record<string, string | undefined>> = {
  [RULES_PATH]: '| Folder | Role |\n|---|---|\n| Inbox | inbox |\n| Waiting | waiting for others |\n',
  [INBOX_PATH]: JSON.stringify({ at: NOW, folders: ['Inbox'], threads: ['a', 'b', 'c'].map((note) => ({ note, ...THREAD })) }),
};
const moveOf = (thread: string): Readonly<Record<string, unknown>> => ({ thread, folder: 'Waiting', summary: 'They must answer.' });
const GOOD_CLEAN_UP = { moves: [moveOf('a'), moveOf('b')], stay: [{ reason: 'not sure', threads: ['c'] }] };
const mail = (note: string): IndexedMessage => ({
  key: `<${note}@mail>`,
  messageId: `AAMk-${note}`,
  utc: THREAD.last,
  direction: 'received',
  from: 'Sender One',
  subject: 'S',
  folder: 'Inbox',
  flag: '',
  categories: [],
  importance: 'normal',
  note,
  to: [],
  position: '1/1',
});
const textWith = (cleanUp: unknown): Readonly<Record<string, string | undefined>> => ({ ...CLEAN_UP_FILES, [TEXT]: JSON.stringify({ cleanUp }) });
const MAILS = ['a', 'b', 'c'].map((note) => mail(note));

type Ran = { readonly result: unknown; readonly files: FilesFake; readonly logger: LoggerFake };

const run = async (texts: Readonly<Record<string, string | undefined>> = {}, seed: FilesFakeSeed = {}, mails: ReadonlyArray<IndexedMessage> | null = MAILS): Promise<Ran> => {
  const merged = Object.fromEntries(Object.entries({ ...SEED, ...texts }).filter((entry): entry is [string, string] => entry[1] !== undefined));
  const files = createFilesFake({ folders: { [WORK]: [] }, ...seed, texts: merged });
  const logger = createLoggerFake();
  const reader = createStoreFake({ indexes: mails === null ? {} : { [INDEX]: mails } });
  const places = { workspace: WORK, home: HOME, store: STORE };
  const plan = createPlan({ files, reader, clock: createClockFake(NOW, 0), logger, ...places, version: '0.1.0', computerZone: 'Europe/Paris' });
  return { result: await plan(COLLECT, TEXT), files, logger };
};

const OLD_PLAN = [
  '# Plan, week of 2026-12-07',
  '',
  '- Made: 2026-12-07 09:00 · Updated: **2026-12-07 18:00**',
  '',
  '## Monday 2026-12-07 (plan made 09:00)',
  '',
  'A quiet day.',
  '',
  '## Your notes',
  '',
  'Call the bank on Friday.',
  '',
].join('\n');

describe('the plan command: the week file as a view of the data', () => {
  it('the first run writes the week file from the data: the meeting in the zone of the store, the item, the sources and no access', async () => {
    const { result, files, logger } = await run();

    expect(result).toEqual({
      ok: true,
      value: {
        file: PLAN,
        zone: 'Asia/Singapore',
        zoneSource: 'store',
        before: null,
        previous: null,
        open: 1,
        agendaRows: 1,
        agendaBadLines: 1,
        cleanUp: 'missing',
        inboxThreads: null,
      },
    });
    const plan = files.written[PLAN] ?? '';
    expect(plan).toContain('- Made: 2026-12-08 10:00 · Updated: **2026-12-08 10:00**');
    expect(plan).toContain('- Time zone: Asia/Singapore (from the store; the profile line "Singapore Standard Time, Singapore, UTC+8 (owner, 2026-12-03)" is not a zone name)');
    expect(plan).toContain('- Sources: decant done · tickets failed (exit code 1)');
    expect(plan).toContain('- No access: 1 files');
    expect(plan).toContain('A day of reviews.');
    expect(plan).toContain('| 16:00–16:30 | Meeting | Weekly review |');
    expect(plan).toContain('- #1 Reply on the offer');
    expect(Object.keys(files.written)).toEqual([MOVES, PLAN]);
    expect(JSON.parse(files.written[MOVES] ?? '')).toEqual({ version: 1, at: NOW, moves: [] });
    expect(logger.calls).toContainEqual({
      level: 'info',
      event: 'plan.written',
      meta: { zoneSource: 'store', open: 1, agendaRows: 1, agendaBadLines: 1, cleanUp: 'missing', inboxThreads: null, pastDays: 0, newWeek: false },
    });
  });

  it('a second run of the week keeps a copy of the old file, its Made stamp, the days before today and the notes', async () => {
    const { result, files } = await run({ [PLAN]: OLD_PLAN });

    expect(result).toMatchObject({ ok: true, value: { before: BEFORE, previous: null } });
    expect(files.written[BEFORE]).toBe(OLD_PLAN);
    const plan = files.written[PLAN] ?? '';
    expect(plan).toContain('- Made: 2026-12-07 09:00 · Updated: **2026-12-08 10:00**');
    expect(plan).toContain('## Monday 2026-12-07 (plan made 09:00)\n\nA quiet day.\n\n## Tuesday 2026-12-08');
    expect(plan.endsWith('## Your notes\n\nCall the bank on Friday.\n')).toBe(true);
  });

  it('the first run of a new week takes the notes of the week before and adds a pointer line to that file, one time', async () => {
    const previousName = 'auto-chef-plan-2026-11-30.md';
    const previousText = OLD_PLAN.replace('2026-12-07', '2026-11-30');
    const { result, files } = await run({ [`${WORK}/${previousName}`]: previousText }, { folders: { [WORK]: [previousName, 'other.md'] } });

    expect(result).toMatchObject({ ok: true, value: { before: BEFORE, previous: previousName } });
    expect(files.written[BEFORE]).toBe(previousText);
    expect(files.written[`${WORK}/${previousName}`]).toBe(`${previousText.trimEnd()}\n\nNext week: [auto-chef-plan-2026-12-07.md](auto-chef-plan-2026-12-07.md)\n`);
    const plan = files.written[PLAN] ?? '';
    expect(plan).toContain('- Made: 2026-12-08 10:00');
    expect(plan).not.toContain('## Monday');
    expect(plan.endsWith('## Your notes\n\nCall the bank on Friday.\n')).toBe(true);

    const again = await run({ [`${WORK}/${previousName}`]: files.written[`${WORK}/${previousName}`] }, { folders: { [WORK]: [previousName] } });
    expect(again.files.written[`${WORK}/${previousName}`]).toBeUndefined();
  });

  it('with no profile line, no store zone, no agenda and no access report: the zone of this computer and empty tables', async () => {
    const { result, files } = await run({
      [`${HOME}/memory/profile.md`]: undefined,
      [`${STORE}/.decant.json`]: undefined,
      [`${STORE}/Calendar/_agenda.jsonl`]: undefined,
      [`${RUN}/no-access.json`]: undefined,
      [COLLECT]: JSON.stringify({ ok: false, startedAt: '2026-12-08T01:55:00.000Z' }),
    });

    expect(result).toMatchObject({ ok: true, value: { zone: 'Europe/Paris', zoneSource: 'computer', agendaRows: 0, agendaBadLines: 0 } });
    expect(files.written[PLAN]).toContain('- No access: 0 files');
    expect(files.written[PLAN]).toContain('- Sources: none');
  });

  it('a text file, an item file or a collect file that cannot be read stops the run, and nothing is written', async () => {
    const refusedText = await run({ [TEXT]: '{"summary": 3}' });
    const noText = await run({ [TEXT]: undefined });
    const badItems = await run({ [`${HOME}/items.json`]: '{"nextId": "one"}' });
    const badCollect = await run({ [COLLECT]: '{}' });

    expect(refusedText.result).toEqual({ ok: false, error: { step: 'plan', cause: 'invalid-text', message: `cannot read the plan text in ${TEXT}: summary must be a text` } });
    expect(noText.result).toMatchObject({ ok: false, error: { step: 'plan', cause: 'not-found' } });
    expect(badItems.result).toMatchObject({ ok: false, error: { step: 'items', cause: 'invalid-items' } });
    expect(badCollect.result).toMatchObject({ ok: false, error: { step: 'readCollect', cause: 'invalid-collect' } });
    for (const ran of [refusedText, noText, badItems, badCollect]) expect(ran.files.written).toEqual({});
  });

  it('C1: a clean-up with each Inbox thread writes the move list with the ids, and the counts of the plan come from it', async () => {
    const { result, files } = await run(textWith(GOOD_CLEAN_UP));

    expect(result).toMatchObject({ ok: true, value: { cleanUp: 'ok', inboxThreads: 3 } });
    const move = { subject: 'S', from: 'Inbox', to: 'Waiting', rule: null, summary: 'They must answer.', last: THREAD.last };
    expect(JSON.parse(files.written[MOVES] ?? '')).toEqual({
      version: 1,
      at: NOW,
      moves: [
        { thread: 'a', ...move, messages: [{ id: 'AAMk-a', key: '<a@mail>' }] },
        { thread: 'b', ...move, messages: [{ id: 'AAMk-b', key: '<b@mail>' }] },
      ],
    });
    expect(files.written[PLAN]).toContain('- Mail clean-up: Inbox 3 · moves 2 (1 folders) · stay 1');
    expect(files.written[PLAN]).toContain('| **Inbox** | **3** | 3 at the collect |');
  });

  it('C3, C6 and C7: a wrong clean-up refuses the text file, and nothing is written', async () => {
    const forgotten = await run({ ...CLEAN_UP_FILES, [TEXT]: JSON.stringify({ cleanUp: { ...GOOD_CLEAN_UP, stay: [] } }) });
    const noReason = await run({ ...CLEAN_UP_FILES, [TEXT]: JSON.stringify({ cleanUp: { ...GOOD_CLEAN_UP, stay: [{ threads: ['c'], reason: 'no move rules yet' }] } }) });
    const noRules = await run({ ...CLEAN_UP_FILES, [RULES_PATH]: undefined, [TEXT]: JSON.stringify({ cleanUp: GOOD_CLEAN_UP }) });

    expect(forgotten.result).toEqual({ ok: false, error: { step: 'plan', cause: 'invalid-text', message: 'cleanUp: 1 Inbox threads are in no group: c' } });
    expect(noReason.result).toMatchObject({ ok: false, error: { message: 'cleanUp: each group that stays needs a reason. No move rule is not a reason' } });
    expect(noRules.result).toMatchObject({ ok: false, error: { message: 'cleanUp: Waiting is not a folder of folder-rules.md with a role other than inbox' } });
    for (const ran of [forgotten, noReason, noRules]) expect(ran.files.written).toEqual({});
  });

  it('a move whose mail has no id, or is not in the Inbox now, refuses the text file, and nothing is written', async () => {
    const texts = textWith(GOOD_CLEAN_UP);
    const noId = await run(texts, {}, [mail('a'), { ...mail('b'), messageId: '' }]);
    const gone = await run(texts, {}, [mail('a')]);

    expect(noId.result).toEqual({ ok: false, error: { step: 'plan', cause: 'invalid-text', message: 'cleanUp: b has a message with no id in the store' } });
    expect(gone.result).toEqual({ ok: false, error: { step: 'plan', cause: 'invalid-text', message: 'cleanUp: b has no message in Inbox now' } });
    for (const ran of [noId, gone]) expect(ran.files.written).toEqual({});
  });

  it('a message index that cannot be read refuses a clean-up with moves; with no move, the plan does not need it', async () => {
    const stay = [{ reason: 'not sure', threads: ['a', 'b', 'c'] }];
    const inbox = await run(textWith(GOOD_CLEAN_UP), {}, null);
    const other = await run(textWith({ stay, otherMoves: [{ ...moveOf('d'), from: 'To do' }] }), {}, null);
    const both = await run(textWith({ moves: [moveOf('a')], stay: [{ reason: 'not sure', threads: ['b', 'c'] }], otherMoves: [{ ...moveOf('d'), from: 'To do' }] }), {}, null);
    const noMove = await run(textWith({ stay }), {}, null);

    for (const ran of [inbox, other, both]) {
      expect(ran.result).toEqual({ ok: false, error: { step: 'plan', cause: 'not-found', message: `no message index in the store (no such path: ${INDEX})` } });
      expect(ran.files.written).toEqual({});
    }
    expect(noMove.result).toMatchObject({ ok: true, value: { cleanUp: 'ok' } });
  });

  it('a move list that cannot be written stops the run before the plan changes', async () => {
    const { result, files } = await run(textWith(GOOD_CLEAN_UP), { failWriteAt: [MOVES] });

    expect(result).toMatchObject({ ok: false, error: { step: 'plan', cause: 'write-failed' } });
    expect(files.written).toEqual({});
  });

  it('C9: with no Inbox list, or a list with no Inbox folder, the plan is written and says not checked', async () => {
    const text = JSON.stringify({ cleanUp: GOOD_CLEAN_UP });
    const noList = await run({ ...CLEAN_UP_FILES, [INBOX_PATH]: undefined, [TEXT]: text });
    const badList = await run({ ...CLEAN_UP_FILES, [INBOX_PATH]: 'not a list', [TEXT]: text });
    const noFolder = await run({ ...CLEAN_UP_FILES, [INBOX_PATH]: JSON.stringify({ at: NOW, folders: [], threads: [] }), [TEXT]: text });

    expect(noList.result).toMatchObject({ ok: true, value: { cleanUp: 'not checked: no Inbox list of changes', inboxThreads: null } });
    expect(badList.result).toMatchObject({ ok: true, value: { cleanUp: 'not checked: no Inbox list of changes', inboxThreads: null } });
    expect(noFolder.result).toMatchObject({ ok: true, value: { cleanUp: 'not checked: no Inbox folder in folder-rules.md', inboxThreads: null } });
    expect(noFolder.files.written[PLAN]).toContain('- Mail clean-up: not checked (no Inbox folder in folder-rules.md)');
  });

  it('R5: the plan reads the receipt of the last close; with none, or one it cannot read, it says no receipt yet', async () => {
    const receipt = { at: '2026-12-08T01:10:00.000Z', noReceipt: null, plugins: [], entries: [{ name: 'plan-copy', hash: 'aaaaaaaaaaaa', result: 'applied', proof: 'the copy' }] };
    const read = await run({ [`${HOME}/plugins-applied.json`]: JSON.stringify(receipt) });
    const unreadable = await run({ [`${HOME}/plugins-applied.json`]: 'not a receipt' });

    expect(read.files.written[PLAN]).toContain('- Plugins (last close 2026-12-08 09:10): 1 applied');
    expect(unreadable.files.written[PLAN]).toContain('- Plugins: no receipt yet');
  });

  it('C2: no counts in the text give missing, and the Inbox count of the list', async () => {
    const { result, files } = await run(CLEAN_UP_FILES);

    expect(result).toMatchObject({ ok: true, value: { cleanUp: 'missing', inboxThreads: 3 } });
    expect(files.written[PLAN]).toContain('- Mail clean-up: missing');
  });

  it('a copy that cannot be written stops the run before the plan changes; a plan that cannot be written is an error', async () => {
    const noCopy = await run({ [PLAN]: OLD_PLAN }, { failWriteAt: [BEFORE] });
    const noPlan = await run({}, { failWriteAt: [PLAN] });

    expect(noCopy.result).toMatchObject({ ok: false, error: { step: 'plan', cause: 'write-failed' } });
    expect(noCopy.files.written[PLAN]).toBeUndefined();
    expect(noPlan.result).toMatchObject({ ok: false, error: { step: 'plan', cause: 'write-failed' } });
  });

  it('a week file or a file of the week before that cannot be read stops the run: the notes of the owner are never lost', async () => {
    const previousName = 'auto-chef-plan-2026-11-30.md';
    const noCurrent = await run({}, { failReadAt: [PLAN] });
    const noPrevious = await run({ [`${WORK}/${previousName}`]: OLD_PLAN }, { folders: { [WORK]: [previousName] }, failReadAt: [`${WORK}/${previousName}`] });

    expect(noCurrent.result).toMatchObject({ ok: false, error: { step: 'plan', cause: 'read-failed' } });
    expect(noPrevious.result).toMatchObject({ ok: false, error: { step: 'plan', cause: 'read-failed' } });
    expect(noCurrent.files.written).toEqual({});
    expect(noPrevious.files.written).toEqual({});
  });
});

describe('the plan command: the reading account of the run', () => {
  const READING = `${RUN}/reading`;
  const QUIET = 'chat | chat | Bot';
  const HIT = 'mail | from | noreply@example.com';
  const item = (id: string, state: string, more: Readonly<Record<string, unknown>> = {}): string => {
    const fields = {
      id,
      kind: 'mail',
      source: `Mailbox/threads/${id}/t.md`,
      title: `Subject ${id}`,
      at: NOW,
      text: 'Please sign the offer today.',
      state,
      rule: null,
      carried: null,
      runs: 0,
    };
    return `${JSON.stringify({ ...fields, ...more })}\n`;
  };
  const ACCOUNT = JSON.stringify({ run: '2026-12-08T01-55-00Z', baseline: false, packs: 1, rules: [{ rule: HIT }, { rule: QUIET }], until: NOW });
  const SEEN = JSON.stringify({ [QUIET]: { firstSeen: '2026-10-01T00:00:00Z' }, [HIT]: { firstSeen: '2026-10-01T00:00:00Z' } });

  it('4.2.1, 4.2.5 and 4.3.6: the header counts, the rule counts, a quiet rule as a warning, and the item not read in 3 runs in Need to know', async () => {
    const items = item('m1', 'to-read', { carried: '2026-12-04T01-55-00Z', runs: 2 }) + item('s1', 'skipped', { rule: HIT }) + item('m2', 'to-read');
    const receipt = `${JSON.stringify({ id: 'm2', read: true, verdict: 'action', reason: 'sign', quote: 'please sign the offer' })}\n`;
    const { files } = await run(
      { [`${READING}/items.jsonl`]: items, [`${READING}/account.json`]: ACCOUNT, [`${READING}/read-01.jsonl`]: receipt, [`${HOME}/state/reading-rules-seen.json`]: SEEN },
      { folders: { [WORK]: [], [READING]: ['items.jsonl', 'account.json', 'read-01.jsonl'] } }
    );
    const plan = files.written[PLAN] ?? '';

    expect(plan).toContain('- Reading: 3 items. Read 1 · Skipped by your rules 1 · Re-saves 0 · Not read 1 (carried to the next run)');
    expect(plan).toContain(`- Skip rule \`${HIT}\`: 1`);
    expect(plan).toContain(`- Warning: the skip rule \`${QUIET}\` skipped nothing in 30 days. It stays until you remove it.`);
    expect(plan).not.toContain(`the skip rule \`${HIT}\` skipped nothing`);
    expect(plan).toContain('- Not read in 3 runs: mail "Subject m1" (Mailbox/threads/m1/t.md). Cause: no receipt line for the item.');
  });

  it('a run with no reading, or a reading that cannot be read, shows no reading line', async () => {
    const none = await run();
    const broken = await run({ [`${READING}/items.jsonl`]: item('m1', 'to-read') }, { failReadAt: [`${READING}/account.json`] });

    expect([(none.files.written[PLAN] ?? '').includes('- Reading:'), (broken.files.written[PLAN] ?? '').includes('- Reading:')]).toEqual([false, false]);
  });
});

describe('the plan command, in more cases', () => {
  it('a run of a new week whose file of the week before has the pointer line keeps no copy, writes only the move list and the plan, and logs a new week', async () => {
    const previousName = 'auto-chef-plan-2026-11-30.md';
    const previousText = `${OLD_PLAN.replace('2026-12-07', '2026-11-30')}\nNext week: [auto-chef-plan-2026-12-07.md](auto-chef-plan-2026-12-07.md)\n`;
    const { result, files, logger } = await run({ [`${WORK}/${previousName}`]: previousText }, { folders: { [WORK]: [previousName] } });

    expect(result).toMatchObject({ ok: true, value: { before: null, previous: previousName } });
    expect(Object.keys(files.written).toSorted((left, right) => left.localeCompare(right))).toEqual([MOVES, PLAN].toSorted((left, right) => left.localeCompare(right)));
    expect(logger.calls.at(-1)?.meta).toMatchObject({ newWeek: true });
  });

  it('counts only the open items', async () => {
    const book = JSON.parse(BOOK) as { readonly items: ReadonlyArray<Readonly<Record<string, unknown>>> };
    const items = [...book.items, { ...book.items[0], id: 2, state: 'done', closed: NOW }];
    const { result } = await run({ [`${HOME}/items.json`]: JSON.stringify({ nextId: 3, items }) });

    expect(result).toMatchObject({ ok: true, value: { open: 1 } });
  });
});
