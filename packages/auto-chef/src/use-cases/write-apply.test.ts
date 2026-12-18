import { describe, expect, it } from 'bun:test';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { LoggerFake } from '../test-helpers/logger-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { StartedProcess } from '../test-helpers/processes-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { ProcessError, Processes, ProcessRun } from './ports/processes.ts';
import { createWriteApply } from './write-apply.ts';

const NOW = '2026-12-17T09:30:00.000Z';
const WORK = 'C:/work';
const HOME = `${WORK}/.auto-chef`;
const STORE = `${HOME}/store`;
const RUN = `${HOME}/runs/2026-12-17T08-00-00Z`;
const ID = '2026-12-17T09-15-00Z';
const BATCH = `${HOME}/writes/${ID}.json`;
const INPUTS = `${RUN}/writes`;
const PID = 4711;

type Line = Readonly<Record<string, unknown>>;

const BASE = { options: {}, op: null, thread: null, from: null, last: null, messages: [], why: 'A reason.', state: 'planned', before: [null], reason: null };
const OP = { op: 'add', list: 'Tasks', title: 'Send the offer' };
const TASK: Line = { ...BASE, n: 1, kind: 'task', command: 'apply-todo-ops', op: OP, title: 'Send the offer' };
const DRAFT: Line = { ...BASE, n: 2, kind: 'calendar', command: 'create-calendar-draft', options: { subject: 'Prep' }, title: 'Prep' };
const beforeOf = (id: string): Line => ({ messageId: id, folder: 'Inbox' });
const moveOf = (n: number, name: string): Line => ({
  ...BASE,
  n,
  kind: 'move',
  command: 'move-mail-message',
  options: { to: 'Waiting' },
  thread: `Mailbox/${name}.md`,
  from: 'Inbox',
  last: '2026-12-16T08:00:00Z',
  messages: [{ id: `AAMk-${name}`, key: `<${name}@mail>` }],
  title: `Subject ${name}`,
  before: [beforeOf(`AAMk-${name}`)],
});
const LINES = [TASK, DRAFT, moveOf(3, 'a'), moveOf(4, 'b')];

const batchText = (lines: ReadonlyArray<Line>, fields: Line = {}): string =>
  JSON.stringify({ version: 1, id: ID, run: RUN, collectStartedAt: '2026-12-17T08:00:00.000Z', collectedAt: '2026-12-17T08:20:00.000Z', lines, ...fields });
// The four lines, some of them with a different state.
const withStates = (states: Readonly<Record<number, Line>>): ReadonlyArray<Line> => LINES.map((line, at) => ({ ...line, ...states[at + 1] }));

const THREADS = [JSON.stringify({ file: 'a.md', conversation_ids: ['CONV-a'] }), JSON.stringify({ file: 'b.md', conversation_ids: ['CONV-b'] })].join('\n');
const TEXTS = { [BATCH]: batchText(LINES), [`${STORE}/Mailbox/_meta/threads.jsonl`]: THREADS };

const CONFIG = 'ask-marcel-office-write config --list --output=json';
const MAILS =
  'ask-marcel-office-read list-mail-messages --filter=receivedDateTime ge 2026-12-17T08:00:00.000Z --select=conversationId,internetMessageId,receivedDateTime,isDraft --top=1000 --output=json';
const WRITE_1 = `ask-marcel-office-write apply-todo-ops --file=${INPUTS}/line-1.json`;
const WRITE_2 = 'ask-marcel-office-write create-calendar-draft --subject=Prep';
const WRITE_3 = `ask-marcel-office-write move-mail-message --ids-file=${INPUTS}/line-3.txt --to=Waiting`;
const WRITE_4 = `ask-marcel-office-write move-mail-message --ids-file=${INPUTS}/line-4.txt --to=Waiting`;
const dry = (command: string): string => `${command} --dry-run --output=json`;
const real = (command: string): string => `${command} --output=json`;

type Outcome = Result<ProcessRun, ProcessError>;

const printed = (document: unknown): Outcome => ok({ exitCode: 0, output: JSON.stringify(document) });
const failed = (error: string): Outcome => ok({ exitCode: 1, output: JSON.stringify({ ok: false, error }) });
const switches = (off: ReadonlyArray<string>): Outcome => {
  const names = ['apply-todo-ops', 'create-calendar-draft', 'move-mail-message'];
  return printed({ ok: true, data: { commands: names.map((name) => ({ name, state: off.includes(name) ? 'off' : 'on' })) } });
};
const mails = (value: ReadonlyArray<Line>): Outcome => printed({ ok: true, data: { value } });
const dryRun = (before?: Line): Outcome => printed({ ok: true, data: { dryRun: true, changes: [{ action: 'x', target: '/x', before }] } });
const wrote = (runId: string, before: Line, after: Line): Outcome => printed({ ok: true, data: { done: 1, runId, changes: [{ action: 'x', target: '/x', before, after }] } });

const GOOD: Readonly<Record<string, Outcome>> = {
  [CONFIG]: switches([]),
  [MAILS]: mails([]),
  [dry(WRITE_1)]: dryRun(),
  [dry(WRITE_2)]: dryRun(),
  [dry(WRITE_3)]: dryRun(beforeOf('AAMk-a')),
  [dry(WRITE_4)]: dryRun(beforeOf('AAMk-b')),
  [real(WRITE_1)]: wrote('run-1', {}, { taskId: 'task-9' }),
  [real(WRITE_2)]: wrote('run-2', {}, { eventId: 'event-9' }),
  [real(WRITE_3)]: wrote('run-3', { messageId: 'AAMk-a' }, { messageId: 'AAMk-a2' }),
  [real(WRITE_4)]: wrote('run-4', { messageId: 'AAMk-b' }, { messageId: 'AAMk-b2' }),
};

type Saved = { readonly apply: unknown; readonly lines: ReadonlyArray<Line> };
type Ran = {
  readonly result: unknown;
  readonly files: FilesFake;
  readonly started: ReadonlyArray<StartedProcess>;
  // The states in the batch file at the start of each real write.
  readonly statesAtWrite: ReadonlyArray<string>;
  readonly logger: LoggerFake;
};
type Setup = {
  readonly outcomes?: Readonly<Record<string, Outcome>>;
  readonly seed?: FilesFakeSeed;
  readonly without?: ReadonlyArray<number>;
};

const savedIn = (files: FilesFake): Saved => JSON.parse(files.written[BATCH] ?? '{"lines":[]}');
const statesIn = (files: FilesFake): string =>
  savedIn(files)
    .lines.map((line) => line['state'])
    .join(' ');

const run = async ({ outcomes = {}, seed = {}, without = [] }: Setup = {}): Promise<Ran> => {
  const files = createFilesFake({ texts: TEXTS, ...seed });
  const fake = createProcessesFake({ ...GOOD, ...outcomes });
  const statesAtWrite: string[] = [];
  const processes: Processes = {
    ...fake,
    run: async (command, options) => {
      const isWrite = command[0] === 'ask-marcel-office-write' && !command.includes('--dry-run') && command[1] !== 'config';
      if (isWrite) statesAtWrite.push(statesIn(files));
      return fake.run(command, options);
    },
  };
  const logger = createLoggerFake();
  const writeApply = createWriteApply({ files, processes, clock: createClockFake(NOW, 0), logger, workspace: WORK, home: HOME, store: STORE, pid: PID });
  return { result: await writeApply(ID, without), files, started: fake.started, statesAtWrite, logger };
};
const withBatch = (lines: ReadonlyArray<Line>, more: Readonly<Record<string, string>> = {}, fields: Line = {}): FilesFakeSeed => ({
  texts: { ...TEXTS, [BATCH]: batchText(lines, fields), ...more },
});
const commandsOf = (ran: Ran): ReadonlyArray<string> => ran.started.map((one) => one.command.join(' '));
const stopped = (cause: string, message: string): unknown => ({ ok: false, error: { step: 'writeApply', cause, message } });

const applyAt = async (id: string): Promise<unknown> => {
  const files = createFilesFake({ texts: { [`${HOME}/writes/${id}.json`]: batchText([], { id }) } });
  const deps = { files, processes: createProcessesFake(), clock: createClockFake(NOW, 0), logger: createLoggerFake() };
  return createWriteApply({ ...deps, workspace: WORK, home: HOME, store: STORE, pid: PID })(id, []);
};

describe('write apply: the writes of a batch', () => {
  it('does the tasks, the calendar drafts, then the moves: a dry run, the state started in the file, one write, the final state', async () => {
    const ran = await run();

    expect(ran.result).toEqual({
      ok: true,
      value: {
        batch: ID,
        file: BATCH,
        counts: { done: 4 },
        runs: [
          { n: 1, title: 'Send the offer', runId: 'run-1' },
          { n: 2, title: 'Prep', runId: 'run-2' },
          { n: 3, title: 'Subject a', runId: 'run-3' },
          { n: 4, title: 'Subject b', runId: 'run-4' },
        ],
        notDone: [],
        notLogged: 0,
      },
    });
    const moves = [MAILS, dry(WRITE_3), real(WRITE_3), dry(WRITE_4), real(WRITE_4)];
    expect(commandsOf(ran)).toEqual([CONFIG, dry(WRITE_1), real(WRITE_1), dry(WRITE_2), real(WRITE_2), ...moves]);
    expect(ran.statesAtWrite).toEqual(['started planned planned planned', 'done started planned planned', 'done done started planned', 'done done done started']);
    expect(ran.started[1]).toEqual({ command: dry(WRITE_1).split(' '), cwd: WORK, timeoutMs: 120_000, wholeStdout: true });
    expect(ran.started[2]).toEqual({ command: real(WRITE_1).split(' '), cwd: WORK, timeoutMs: 600_000, wholeStdout: true });
    expect(ran.files.written[`${INPUTS}/line-1.json`]).toBe(JSON.stringify({ ops: [OP] }));
    expect(savedIn(ran.files).apply).toBeNull();
    const change = { before: { messageId: 'AAMk-a' }, after: { messageId: 'AAMk-a2' } };
    expect(savedIn(ran.files).lines[2]).toMatchObject({ state: 'done', runId: 'run-3', writtenAt: NOW, changes: [change], logged: true });
    expect(ran.logger.calls).toEqual([{ level: 'info', event: 'writes.applied', meta: { done: 4, notDone: 0, notLogged: 0 } }]);
  });

  it('a command that is off stops the run before the first write, and the answer names each one with its lines', async () => {
    const off = { [CONFIG]: switches(['move-mail-message', 'create-calendar-draft']) };
    const ran = await run({ outcomes: off });
    const without = await run({ outcomes: off, without: [2, 3, 4] });

    expect(ran.result).toEqual(
      stopped('command-off', 'ask-marcel-office-write has these commands off: create-calendar-draft (line 2), move-mail-message (lines 3, 4). Nothing is written.')
    );
    expect(commandsOf(ran)).toEqual([CONFIG]);
    expect([statesIn(ran.files), savedIn(ran.files).apply]).toEqual(['planned planned planned planned', null]);
    expect(without.result).toMatchObject({ ok: true, value: { counts: { done: 1, 'left-out': 3 }, notDone: [] } });
    expect(commandsOf(without)).toEqual([CONFIG, dry(WRITE_1), real(WRITE_1)]);
  });

  it('a list of commands that cannot be read stops the run before the first write', async () => {
    const noSignIn = await run({ outcomes: { [CONFIG]: failed('the file is damaged') } });
    const noProgram = await run({ outcomes: { [CONFIG]: err({ kind: 'not-started', message: 'not found' }) } });

    expect(noSignIn.result).toEqual(stopped('no-config', 'ask-marcel-office-write gave no list of its commands. Nothing is written.'));
    expect(noProgram.result).toEqual(stopped('not-started', 'ask-marcel-office-write: not found. Nothing is written.'));
    expect([commandsOf(noSignIn), commandsOf(noProgram)]).toEqual([[CONFIG], [CONFIG]]);
  });

  it('a line whose dry run is not the one of the plan stays, and its write does not start', async () => {
    const reason = 'The message is no longer there.';
    const outcomes = { [dry(WRITE_2)]: failed(reason), [dry(WRITE_3)]: dryRun({ messageId: 'AAMk-a', folder: 'Archive' }) };
    const ran = await run({ outcomes });

    expect(ran.result).toMatchObject({
      ok: true,
      value: {
        counts: { done: 2, stayed: 2 },
        notDone: [
          { n: 2, title: 'Prep', state: 'stayed', reason, runId: null },
          { n: 3, title: 'Subject a', state: 'stayed', reason: 'the item changed after write plan', runId: null },
        ],
      },
    });
    expect(commandsOf(ran)).not.toContain(real(WRITE_2));
    expect(commandsOf(ran)).not.toContain(real(WRITE_3));
  });

  it('a newer mail keeps its thread where it is; with no list of the new mails, no mail moves and the other lines are done', async () => {
    const newer = { conversationId: 'CONV-a', internetMessageId: '<new@mail>', receivedDateTime: '2026-12-17T09:00:00Z', isDraft: false };
    const one = await run({ outcomes: { [MAILS]: mails([newer]) } });
    const none = await run({ outcomes: { [MAILS]: err({ kind: 'timed-out', message: 'stopped after 120 seconds' }) } });
    const noThreads = await run({ seed: { texts: { [BATCH]: batchText(LINES) } } });

    expect(one.result).toMatchObject({ value: { counts: { done: 3, stayed: 1 }, notDone: [{ n: 3, reason: 'a newer mail came in this thread' }] } });
    expect(commandsOf(one)).not.toContain(dry(WRITE_3));
    expect(none.result).toMatchObject({ value: { counts: { done: 2, stayed: 2 }, notDone: [{ reason: 'the new mails cannot be read: stopped after 120 seconds' }, {}] } });
    expect(noThreads.result).toMatchObject({ value: { counts: { done: 2, stayed: 2 }, notDone: [{ reason: 'the store has no conversation id of this thread' }, {}] } });
  });
});

describe('write apply: a batch that it cannot use', () => {
  it('a line that a different batch of the same run did, or possibly did, is refused with the name of that batch', async () => {
    const folder = `${HOME}/writes`;
    const texts = {
      [`${folder}/one.json`]: batchText(withStates({ 1: { state: 'done' }, 3: { state: 'started' } }), { id: 'one' }),
      [`${folder}/two.json`]: batchText(withStates({ 2: { state: 'done' } }), { id: 'two', run: `${HOME}/runs/2026-12-16T08-00-00Z` }),
      [`${folder}/old.json`]: 'x',
    };
    const entries = { [folder]: ['one.json', 'two.json', 'old.json', `${ID}.json`, 'notes.txt'].map((name) => ({ name, isFolder: false, modifiedAt: NOW })) };
    const ran = await run({ seed: { texts: { ...TEXTS, ...texts }, entries } });

    expect(ran.result).toMatchObject({
      ok: true,
      value: {
        counts: { refused: 2, done: 2 },
        notDone: [
          { n: 1, state: 'refused', reason: 'the batch one did this line' },
          { n: 3, state: 'refused', reason: 'the batch one possibly did this line' },
        ],
      },
    });
    const noFolder = await run({ seed: { texts: TEXTS, failEntriesAt: [folder] } });
    const unread = await run({ seed: { texts: { ...TEXTS, ...texts }, entries, failReadAt: [`${folder}/one.json`] } });
    expect(noFolder.result).toEqual(stopped('read-failed', `cannot list ${folder}`));
    expect(unread.result).toEqual(stopped('read-failed', `cannot read ${folder}/one.json`));
    expect([noFolder.started, unread.started]).toEqual([[], []]);
  });

  it('a batch that is not there, that is damaged, or that has a different id is refused', async () => {
    const missing = await run({ seed: { texts: {} } });
    const damaged = await run({ seed: withBatch([{ ...TASK, command: 'delete-todo-task', op: null }]) });
    const other = await run({ seed: withBatch(LINES, {}, { id: 'other' }) });
    const wrongRun = await run({ seed: withBatch(LINES, {}, { run: 'C:/elsewhere' }) });
    const notARun = await run({ seed: withBatch(LINES, {}, { run: `${HOME}/runs/old` }) });

    expect(missing.result).toEqual(stopped('not-found', `no batch ${ID}: run write plan first (no such path: ${BATCH})`));
    expect(damaged.result).toEqual(stopped('invalid-batch', `${BATCH}: line 1: the command delete-todo-task is not for a batch. Run write plan again`));
    expect(other.result).toEqual(stopped('invalid-batch', `${BATCH}: the file has the id other. Run write plan again`));
    expect(wrongRun.result).toEqual(stopped('invalid-batch', `${BATCH}: the run folder is not in this workspace. Run write plan again`));
    expect(notARun.result).toEqual(wrongRun.result);
    for (const ran of [missing, damaged, other, wrongRun]) expect([ran.started, ran.files.written]).toEqual([[], {}]);
  });

  it('a batch older than 30 days is refused; one of 30 days is not', async () => {
    expect(await applyAt('2026-11-17T09-29-59Z')).toEqual(stopped('expired', 'the batch 2026-11-17T09-29-59Z is older than 30 days: run write plan again'));
    expect(await applyAt('2026-11-17T09-30-00Z')).toMatchObject({ ok: true });
  });

  it('a line number of --without that is wrong is refused, and nothing starts', async () => {
    const ran = await run({ without: [9] });

    expect(ran.result).toEqual(stopped('wrong-lines', 'the batch has no line 9'));
    expect([ran.started, ran.files.written]).toEqual([[], {}]);
  });
});
