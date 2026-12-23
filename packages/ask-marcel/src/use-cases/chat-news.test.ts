import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';
import { createDone } from './done.ts';
import type { StoreFile } from './ports/store.ts';

// A collect takes minutes, and it reads the chats before its end. A message that is sent in between comes with the next
// collect, though it is older than the end of the last one (`since`).
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [INDEX, COLLECT, NOTE] = [`${STORE}/Mailbox/_meta/messages.jsonl`, `${HOME}/collect.json`, 'Chats/Garden/2026-12-01.md'];
const SNAPSHOT = 'state/messages-2026-12-01T07-00-00Z.jsonl';

type Message = { readonly id: string; readonly time: string };
type Row = Readonly<Record<string, unknown>>;
type Read = { readonly line: string; readonly digest: string; readonly messages: ReadonlyArray<string> };
// `time`: when the collect starts. It ends 10 minutes later, and reads the chats after 1 minute.
type Run = { readonly time: string; readonly note: ReadonlyArray<Message>; readonly rows: ReadonlyArray<Row>; readonly isStopped?: boolean; readonly other?: string };

// The note of a day, as ask-marcel-office-sync 0.3.0 writes it.
const noteOf = (messages: ReadonlyArray<Message>): string =>
  [
    '---',
    'chat: "Garden"',
    'day: "2026-12-01"',
    '---',
    '',
    '# Garden, 2026-12-01',
    ...messages.flatMap(({ id, time }) => ['', `### ${time} · Sam Lee`, '', `message_id \`${id}\``, '', `Text ${id}`]),
    '',
  ].join('\n');

const added = (...ids: ReadonlyArray<string>): Row => ({ source_kind: 'chats', kind: 'updated', what: ['new_message'], path: NOTE, new_message_ids: ids, edited_message_ids: [] });

// The files, and the change files of the store.
type Disk = { readonly files: FilesFake; readonly runs: StoreFile[] };
const newDisk = (more: FilesFakeSeed = {}): Disk => ({
  runs: [],
  files: createFilesFake({ ...more, texts: { [INDEX]: '', [`${HOME}/state.json`]: JSON.stringify({ cursor: '2026-12-01T07:10:00.000Z', snapshot: SNAPSHOT }), ...more.texts } }),
});

// What the triage reads of the note: all of it when the digest says so, from the message that it names, else each message
// after `since`.
const readOf = (line: string, since: string, messages: ReadonlyArray<Message>): ReadonlyArray<string> => {
  if (line.includes('Messages: all')) return messages.map(({ id }) => id);
  const first = messages.findIndex(({ id }) => line.includes(`\`${id}\``));
  const read = first === -1 ? messages.filter(({ time }) => `2026-12-01T${time}:59Z` > since) : messages.slice(first);
  return read.map(({ id }) => id);
};

const runAt = async ({ files, runs }: Disk, { time, note, rows, isStopped = false, other }: Run): Promise<Read> => {
  const start = new Date(`2026-12-01T${time}:00.000Z`);
  const [startedAt, readAt, endedAt] = [0, 1, 10].map((minutes) => new Date(start.getTime() + minutes * 60_000).toISOString()) as [string, string, string];
  const changeFile = `${startedAt.replaceAll(':', '-')}/changes.jsonl`;
  await files.writeText(`${STORE}/${NOTE}`, noteOf(note));
  await files.writeText(`${STORE}/_runs/${changeFile}`, rows.map((row) => `${JSON.stringify(row)}\n`).join(''));
  await files.writeText(COLLECT, JSON.stringify({ ok: true, startedAt, endedAt, sources: [], agentPlugins: [] }));
  runs.push({ path: changeFile, modifiedAt: readAt });
  const state = await files.readText(`${HOME}/state.json`);
  const { snapshot } = JSON.parse(state.ok ? state.value : '{}') as {
    readonly snapshot: string;
  };
  const store = createStoreFake({
    indexes: { [INDEX]: [], [`${HOME}/${snapshot}`]: [] },
    files: [NOTE, ...(other === undefined ? [] : [other])].map((path) => ({ path, modifiedAt: readAt })),
    outputs: { [`${STORE}/_runs`]: runs, [`${STORE}/To Do/Garden`]: [{ path: 'undated/b.md', modifiedAt: readAt }] },
  });
  const places = { files, logger: createLoggerFake(), home: HOME, workspace: WORKSPACE, storeFolder: STORE, plugins: [] };
  const changes = createChanges({ ...places, store, clock: createClockFake(endedAt, 0), accounted: [], marker: `${HOME}/store-sync.json` });
  const result = await changes(COLLECT);
  if (!result.ok) throw new Error(result.error.message);
  if (!isStopped) expect(await createDone({ ...places, agentPlugins: [] })(COLLECT)).toMatchObject({ ok: true });
  const digest = files.written[result.value.digestFile] ?? '';
  const line = digest.split('\n').find((one) => one.includes(NOTE)) ?? '';
  return { line, digest, messages: readOf(line, result.value.since, note) };
};

const [M1, M5, M30, M65] = [
  { id: 'm1', time: '08:00' },
  { id: 'm5', time: '08:05' },
  { id: 'm30', time: '08:30' },
  { id: 'm65', time: '09:05' },
];
// The first run: its collect reads the chats at 08:01, and ends at 08:10.
const FIRST_RUN: Run = { time: '08:00', note: [M1], rows: [added('m1')] };
const lineOf = (messages: string): string => `- 2026-12-01T09:01:00.000Z changed file: ${NOTE}. Messages: ${messages}`;

const ALL = 'all, the store does not say which are new';

describe('a chat message that is sent while a collect runs', () => {
  it('is read by the next run, and each message is read one time', async () => {
    const disk = newDisk();

    const before = await runAt(disk, FIRST_RUN);
    const after = await runAt(disk, { time: '09:00', note: [M1, M5, M30], rows: [added('m5', 'm30')] });
    const last = await runAt(disk, { time: '10:00', note: [M1, M5, M30, M65], rows: [added('m65')] });

    expect([before.messages, after.messages, last.messages]).toEqual([['m1'], ['m5', 'm30'], ['m65']]);
    expect(after.line).toBe(lineOf('from 08:05 on, first message_id `m5`'));
    expect(disk.files.written[`${HOME}/runs/2026-12-01T09-00-00Z/changes.jsonl`]).toContain('"messages":"from 08:05 on, first message_id `m5`"');
  });

  it('is read after a run that stopped, together with the messages of that run', async () => {
    const disk = newDisk();
    await runAt(disk, FIRST_RUN);
    await runAt(disk, { time: '08:20', note: [M1, M5], rows: [added('m5')], isStopped: true });

    const { messages } = await runAt(disk, { time: '09:00', note: [M1, M5, M30], rows: [added('m30')] });

    expect(messages).toEqual(['m5', 'm30']);
  });
});

describe('the messages of a chat note that a run reads', () => {
  it('start at the first new one, also for one chat that failed for some runs', async () => {
    const disk = newDisk();
    await runAt(disk, { time: '10:00', note: [], rows: [] });

    const { messages } = await runAt(disk, { time: '11:00', note: [M1, M5, M65], rows: [added('m1', 'm5', 'm65')] });

    expect(messages).toEqual(['m1', 'm5', 'm65']);
  });

  it('are found in a note that gives a day with the time, as a later version writes it', async () => {
    const disk = newDisk();
    await runAt(disk, FIRST_RUN);

    const { line } = await runAt(disk, { time: '09:00', note: [{ id: 'm0', time: '2026-11-30 23:50' }, M1], rows: [added('m0')] });

    expect(line).toBe(lineOf('from 23:50 on, first message_id `m0`'));
  });

  it.each([
    ['an edit', { edited_message_ids: ['m1'] }, 'none is new, only the edited message_id `m1`'],
    ['a removal', { new_message_ids: null, removed_message_ids: ['m0'] }, 'none is new, one went'],
  ])('are no new ones after %s only', async (_, row, words) => {
    const disk = newDisk();
    await runAt(disk, FIRST_RUN);

    const { line } = await runAt(disk, { time: '09:00', note: [M1], rows: [{ ...added(), ...row }] });

    expect(line).toBe(lineOf(words));
  });

  it('start at the first new one after the chat got a new name between two updates', async () => {
    const disk = newDisk();
    await runAt(disk, FIRST_RUN);
    await runAt(disk, { time: '08:20', note: [M1, M5], rows: [{ ...added('m5'), path: 'Chats/Old name/2026-12-01.md' }], isStopped: true });

    const { messages } = await runAt(disk, { time: '09:00', note: [M1, M5, M30], rows: [added('m30')] });

    expect(messages).toEqual(['m5', 'm30']);
  });

  it.each([
    ['no row for the note, as when a picture came late', []],
    [
      'an edit in another note only',
      [
        {
          ...added(),
          path: 'Chats/Roof/2026-12-01.md',
          edited_message_ids: ['r1'],
        },
      ],
    ],
    ['a row with no ids', [added()]],
    ['a new message that the note does not have', [added('gone')]],
    ['a new message that is gone, and an edit', [{ ...added('gone'), edited_message_ids: ['m1'] }]],
  ])('are all of them with %s', async (_, rows) => {
    const disk = newDisk();
    await runAt(disk, FIRST_RUN);

    const { line } = await runAt(disk, { time: '09:00', note: [M1, M5], rows });

    expect(line).toBe(lineOf(ALL));
  });

  it.each([[NOTE], ['_runs/2026-12-01T09-00-00.000Z/changes.jsonl']])('are all of them when a file cannot be read: %s', async (path) => {
    const disk = newDisk({ failReadAt: [`${STORE}/${path}`] });
    await runAt(disk, FIRST_RUN);

    const { line } = await runAt(disk, { time: '09:00', note: [M1, M5], rows: [added('m5')] });

    expect(line).toBe(lineOf(ALL));
  });
});

describe('what does not tell which messages are new', () => {
  it('is a store that can have deleted run folders: then a run reads all of the note', async () => {
    const disk = newDisk({ texts: { [`${HOME}/state.json`]: JSON.stringify({ cursor: '2026-11-20T07:10:00.000Z', snapshot: SNAPSHOT }) } });

    const { line } = await runAt(disk, { time: '09:00', note: [M1, M5], rows: [added('m5')] });

    expect(line).toBe(lineOf(ALL));
  });

  it('is not the card of a shared file, which has no messages', async () => {
    const card = 'Chats/Garden/2026-12-01/_linked/Budget.docx.md';
    const disk = newDisk();
    await runAt(disk, FIRST_RUN);

    const { digest, line } = await runAt(disk, { time: '09:00', note: [M1, M5], rows: [added('m5')], other: card });

    expect(line).toBe(lineOf('from 08:05 on, first message_id `m5`'));
    expect(digest).toContain(`changed file: ${card}\n`);
  });
});

// `failed-sources.test.ts` holds the line on the chats that work again. A run gets it only when the notes do not tell.
describe('the chats that work again after a failure', () => {
  const LINE = 'The chats work again. Read their messages after 2026-12-01T08:00:00.000Z';
  const [LAST, PROBLEMS] = [`${STORE}/.last-update.json`, `${STORE}/_runs/2026-12-01T09-00-00.000Z/problems.jsonl`];
  const ROW = { version: 1, source_kind: 'chats', source: 'Chats', list: 'failed', item: 'Chats', message: 'failed at listChats: transient: timeout' };
  const RECOVERY: Run = { time: '10:00', note: [M1, M5, M30], rows: [added('m5', 'm30')] };
  // The chats worked at 08:00 and failed at 09:00. The next update is the one of 10:00.
  const failingDisk = async (): Promise<Disk> => {
    const disk = newDisk();
    await disk.files.writeText(LAST, '{"at":"2026-12-01T08:00:00.000Z"}');
    await runAt(disk, FIRST_RUN);
    await disk.files.writeText(LAST, '{"at":"2026-12-01T09:00:00.000Z"}');
    await disk.files.writeText(PROBLEMS, JSON.stringify(ROW));
    await runAt(disk, { time: '09:00', note: [M1], rows: [] });
    await disk.files.writeText(LAST, '{"at":"2026-12-01T10:00:00.000Z"}');
    return disk;
  };

  it('have one time, the one of their notes', async () => {
    const { messages, digest } = await runAt(await failingDisk(), RECOVERY);

    expect(messages).toEqual(['m5', 'm30']);
    expect(digest).not.toContain(LINE);
  });

  it('have the time of their notes again after a run that stopped', async () => {
    const disk = await failingDisk();
    await runAt(disk, { ...RECOVERY, isStopped: true });

    const { messages, digest } = await runAt(disk, { time: '11:00', note: [M1, M5, M30, M65], rows: [added('m65')] });

    expect(messages).toEqual(['m5', 'm30', 'm65']);
    expect(digest).not.toContain(LINE);
  });

  it('are read again after a scheduled run that the owner did not continue, until a run closes', async () => {
    const disk = await failingDisk();
    await runAt(disk, RECOVERY);
    await disk.files.writeText(`${HOME}/pending-run.json`, '{"run":"2026-12-01T10-00-00Z"}');
    const next: Run = { time: '11:00', note: [M1, M5, M30, M65], rows: [added('m65')] };

    const stopped = await runAt(disk, { ...next, isStopped: true });
    const again = await runAt(disk, { ...next, time: '12:00', rows: [] });
    const last = await runAt(disk, { ...next, time: '13:00' });

    expect([stopped, again, last].map(({ digest }) => digest.includes(LINE))).toEqual([true, true, false]);
  });
});

// The items of the other sources come as news by the time at which the store got them.
describe('another item that changes while a collect runs', () => {
  const [THREAD, TASK] = ['Group inboxes/Garden/a.md', 'To Do/Garden/undated/b.md'];
  const texts = {
    [`${STORE}/${THREAD}`]: '---\nlast_message: "2026-12-01T08:05:00Z"\n---\n',
    [`${STORE}/${TASK}`]: '---\ntask_id: T1\nstatus: notStarted\nlast_modified: "2026-12-01T08:05:00Z"\n---\n',
  };

  it.each([
    ['a group thread', THREAD, { source_kind: 'group', kind: 'updated', path: THREAD }],
    [
      'a task',
      TASK,
      {
        source_kind: 'todo',
        kind: 'updated',
        what: ['title'],
        key: 'T1',
        path: TASK,
      },
    ],
    ['a task of a new list', TASK, { source_kind: 'todo', kind: 'added', key: 'T1', path: TASK }],
  ])('is news of the next run: %s', async (_, path, row) => {
    const disk = newDisk({ texts });
    await runAt(disk, FIRST_RUN);

    const { digest } = await runAt(disk, { time: '09:00', note: [M1], rows: [row], other: path });

    expect(digest).toContain(`changed file: ${path}`);
  });
});
