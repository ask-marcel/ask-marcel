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
import type { ProcessError, ProcessRun } from './ports/processes.ts';
import { createWriteUndo } from './write-undo.ts';

const NOW = '2026-12-18T10:00:00.000Z';
const WORK = 'C:/work';
const HOME = `${WORK}/.auto-chef`;
const RUN = `${HOME}/runs/2026-12-17T08-00-00Z`;
const ID = '2026-12-17T09-15-00Z';
const BATCH = `${HOME}/writes/${ID}.json`;
const LOG = `${HOME}/writes.jsonl`;
const PID = 4711;

type Line = Readonly<Record<string, unknown>>;

const BASE = { options: {}, op: null, thread: null, from: null, last: null, messages: [], why: 'A reason.', before: [null], reason: null, logged: true };
const written = (runId: string, after: Line): Line => ({ state: 'done', runId, writtenAt: '2026-12-17T09:30:00.000Z', changes: [{ before: null, after }] });
const TASK: Line = {
  ...BASE,
  n: 1,
  kind: 'task',
  command: 'apply-todo-ops',
  op: { op: 'add', list: 'Tasks', title: 'Send the offer' },
  title: 'Send the offer',
  ...written('r1', { taskId: 'T1' }),
};
const DRAFT: Line = { ...BASE, n: 2, kind: 'calendar', command: 'create-calendar-draft', options: { subject: 'Prep' }, title: 'Prep', ...written('r2', { eventId: 'E1' }) };
const moveOf = (n: number, name: string, state = 'done'): Line => ({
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
  before: [{ messageId: `AAMk-${name}`, folder: 'Inbox' }],
  state,
  runId: `r${n}`,
  writtenAt: '2026-12-17T09:30:00.000Z',
  changes: [{ before: { messageId: `AAMk-${name}` }, after: { messageId: `NEW-${name}` } }],
});
const LINES = [TASK, DRAFT, moveOf(3, 'a'), moveOf(4, 'b', 'partial')];

const batchText = (lines: ReadonlyArray<Line>, fields: Line = {}): string =>
  JSON.stringify({ version: 1, id: ID, run: RUN, collectStartedAt: '2026-12-17T08:00:00.000Z', collectedAt: '2026-12-17T08:20:00.000Z', lines, ...fields });
const withStates = (states: Readonly<Record<number, Line>>): ReadonlyArray<Line> => LINES.map((line, at) => ({ ...line, ...states[at + 1] }));

const undoOf = (runId: string): string => `ask-marcel-office-write undo ${runId} --apply --output=json`;
const dryOf = (runId: string): string => `ask-marcel-office-write undo ${runId} --output=json`;

type Outcome = Result<ProcessRun, ProcessError>;

const printed = (document: unknown): Outcome => ok({ exitCode: 0, output: JSON.stringify(document) });
const failed = (error: string, errorCode: string): Outcome => ok({ exitCode: 1, output: JSON.stringify({ ok: false, error, errorCode }) });
const answered = (status: string, after: Line, more: Line = {}): Outcome =>
  printed({ ok: true, data: { runId: 'x', command: 'x', applied: status !== 'will-undo', changes: [{ action: 'x', target: '/x', after, undo: 'x', status, ...more }] } });

const AFTERS: Readonly<Record<string, Line>> = { r1: { taskId: 'T1' }, r2: { eventId: 'E1' }, r3: { messageId: 'NEW-a' }, r4: { messageId: 'NEW-b' } };
const GOOD: Readonly<Record<string, Outcome>> = Object.fromEntries(
  Object.entries(AFTERS).flatMap(([runId, after]) => [
    [undoOf(runId), answered('undone', after)],
    [dryOf(runId), answered('will-undo', after)],
  ])
);

type Saved = { readonly apply: unknown; readonly lines: ReadonlyArray<Line> };
type Ran = { readonly result: unknown; readonly files: FilesFake; readonly started: ReadonlyArray<StartedProcess>; readonly logger: LoggerFake };
type Setup = {
  readonly outcomes?: Readonly<Record<string, Outcome>>;
  readonly seed?: FilesFakeSeed;
  readonly lines?: ReadonlyArray<number>;
  readonly apply?: boolean;
  readonly running?: ReadonlyArray<number>;
};

const withBatch = (lines: ReadonlyArray<Line>, more: Readonly<Record<string, string>> = {}, fields: Line = {}): FilesFakeSeed => ({
  texts: { [BATCH]: batchText(lines, fields), ...more },
});

const run = async ({ outcomes = {}, seed = withBatch(LINES), lines = [], apply = true, running = [] }: Setup = {}): Promise<Ran> => {
  const files = createFilesFake(seed);
  const processes = createProcessesFake({ ...GOOD, ...outcomes }, { running });
  const logger = createLoggerFake();
  const writeUndo = createWriteUndo({ files, processes, clock: createClockFake(NOW, 0), logger, workspace: WORK, home: HOME, pid: PID });
  return { result: await writeUndo(ID, lines, apply), files, started: processes.started, logger };
};

const savedIn = (files: FilesFake): Saved => JSON.parse(files.written[BATCH] ?? '{"lines":[]}');
const statesIn = (files: FilesFake): string =>
  savedIn(files)
    .lines.map((line) => line['state'])
    .join(' ');
const commandsOf = (ran: Ran): ReadonlyArray<string> => ran.started.map((one) => one.command.join(' '));
const stopped = (cause: string, message: string): unknown => ({ ok: false, error: { step: 'writeUndo', cause, message } });
const logOf = (files: FilesFake): ReadonlyArray<Line> => (files.written[LOG] ?? '').split('\n').flatMap((line) => (line === '' ? [] : [JSON.parse(line)]));
const textOf = (lines: ReadonlyArray<Line>): string => lines.map((line) => `${JSON.stringify(line)}\n`).join('');
const lineThreeStopped = (reason: string): string => `line 3 (undo of r3): ${reason}. Lines undone: 1. Start the same command again to go on`;

describe('write undo: an undo that is not complete, and a stop', () => {
  it('an item that changed makes the line undo-partial; the next start tries the line again', async () => {
    const changed = answered('changed', { messageId: 'NEW-a' }, { reason: 'The item changed after the run.' });
    const first = await run({ outcomes: { [undoOf('r3')]: changed } });
    const second = await run({ seed: { texts: { [BATCH]: first.files.written[BATCH] ?? '' } } });

    expect(first.result).toMatchObject({
      value: { lines: [{ n: 4, complete: true }, { n: 3, state: 'undo-partial', complete: false, reason: 'changed: The item changed after the run.' }, {}, {}] },
    });
    expect(statesIn(first.files)).toEqual('undone undone undo-partial undone');
    expect(commandsOf(second)).toEqual([undoOf('r3')]);
    expect(statesIn(second.files)).toEqual('undone undone undone undone');
  });

  it('no sign-in in the middle stops the run: the lines after it are undone, that line keeps its state, and the next ones are not touched', async () => {
    const atUndo = await run({ outcomes: { [undoOf('r3')]: failed('no token', 'not_authenticated') } });
    const noStart = await run({ outcomes: { [undoOf('r3')]: err({ kind: 'not-started', message: 'not found' }) } });

    expect(atUndo.result).toEqual(stopped('no-answer', lineThreeStopped('no token')));
    expect(noStart.result).toEqual(stopped('not-started', lineThreeStopped('not found')));
    for (const ran of [atUndo, noStart]) expect([statesIn(ran.files), savedIn(ran.files).apply]).toEqual(['done done done undone', null]);
    expect(commandsOf(atUndo)).toEqual([undoOf('r4'), undoOf('r3')]);
  });

  it('an undo that passes its time limit stays undoing; the next start does it again, and a missing item was possibly put back at the stop', async () => {
    const first = await run({ outcomes: { [undoOf('r4')]: err({ kind: 'timed-out', message: 'stopped after 600 seconds' }) } });
    const second = await run({ seed: { texts: { [BATCH]: first.files.written[BATCH] ?? '' } }, outcomes: { [undoOf('r4')]: answered('missing', { messageId: 'NEW-b' }) } });

    expect(first.result).toMatchObject({ value: { lines: [{ n: 4, state: 'undoing', complete: false, reason: 'stopped after 600 seconds' }, {}, {}, {}] } });
    expect(statesIn(first.files)).toEqual('undone undone undone undoing');
    expect(commandsOf(second)).toEqual([undoOf('r4')]);
    expect(second.result).toMatchObject({ value: { lines: [{ n: 4, state: 'undo-partial', reason: 'missing: possibly put back at the stop: look at the item' }] } });
  });

  it('a batch file that cannot be saved before an undo stops the run, and the undo does not start', async () => {
    const atStart = await run({ seed: { ...withBatch(LINES), failWriteAt: [BATCH] } });
    const beforeUndo = await run({ seed: { ...withBatch(LINES), failWriteAfter: { [BATCH]: 1 } } });
    const afterUndo = await run({ seed: { ...withBatch(LINES), failWriteAfter: { [BATCH]: 2 } } });

    expect(atStart.result).toEqual(stopped('write-failed', `cannot write ${BATCH}`));
    expect(atStart.started).toEqual([]);
    expect(beforeUndo.result).toEqual(stopped('write-failed', `line 4 (undo of r4): cannot write ${BATCH}. Lines undone: 0. Start the same command again to go on`));
    expect(beforeUndo.started).toEqual([]);
    const notSaved = `line 4 (undo of r4) has the state undone, but it is not saved: cannot write ${BATCH}. The next start does its undo again`;
    expect(afterUndo.result).toEqual(stopped('write-failed', notSaved));
    expect(commandsOf(afterUndo)).toEqual([undoOf('r4')]);
  });
});

describe('write undo: a batch that it cannot use, and the write log', () => {
  it('a second start while write apply or write undo runs is refused; an old, a missing or a damaged batch is refused', async () => {
    const apply = { pid: 99, at: '2026-12-18T09:55:00.000Z' };
    const busy = await run({ seed: withBatch(LINES, {}, { apply }), running: [99], apply: false });
    const old = createWriteUndo({
      files: createFilesFake(),
      processes: createProcessesFake(),
      clock: createClockFake('2026-12-18T09:15:01.000Z', 0),
      logger: createLoggerFake(),
      workspace: WORK,
      home: HOME,
      pid: PID,
    });
    const missing = await run({ seed: {} });
    const damaged = await run({ seed: { texts: { [BATCH]: '{}' } } });

    expect(busy.result).toEqual(stopped('busy', `a write apply or a write undo of the batch ${ID} runs now (process 99). Wait for its end, then start the same command again`));
    const tooOld: unknown = await old('2026-11-18T09-15-00Z', [], true);

    expect(tooOld).toEqual(stopped('expired', 'the batch 2026-11-18T09-15-00Z is older than 30 days: the write tool keeps an undo 30 days only'));
    expect(missing.result).toMatchObject({ ok: false, error: { step: 'writeUndo', cause: 'not-found' } });
    expect(damaged.result).toMatchObject({ ok: false, error: { step: 'writeUndo', cause: 'invalid-batch' } });
    for (const ran of [busy, missing, damaged]) expect(ran.started).toEqual([]);
  });

  it('a log that cannot be written stops nothing; the next start adds the missing lines one time', async () => {
    const first = await run({ seed: { ...withBatch(LINES), failWriteAt: [LOG] } });
    const second = await run({ seed: { texts: { [BATCH]: first.files.written[BATCH] ?? '' } } });

    expect(first.result).toMatchObject({ ok: true, value: { notLogged: 4 } });
    expect(second.started).toEqual([]);
    expect(second.result).toMatchObject({ ok: true, value: { lines: [], notLogged: 0 } });
    expect(logOf(second.files)).toHaveLength(4);
    expect(second.logger.calls).toContainEqual({ level: 'info', event: 'writes.undone', meta: { undone: 0, notUndone: 0, noUndo: 0, notLogged: 0 } });

    // The start adds a write that is not in the log, with its time. An undo that put nothing back adds no line.
    const changed = { [undoOf('r3')]: answered('changed', { messageId: 'NEW-a' }) };
    const repaired = await run({ lines: [3], outcomes: changed, seed: withBatch(withStates({ 1: { logged: false } }), { [LOG]: 'x\n' }) });
    const unread = await run({ lines: [3], outcomes: changed, seed: { ...withBatch(LINES), failReadAt: [LOG] } });

    expect(repaired.files.written[LOG]).toBe(`x\n${textOf([{ at: '2026-12-17T09:30:00.000Z', batch: ID, runId: 'r1', kind: 'task-added', id: 'T1' }])}`);
    expect(savedIn(repaired.files).lines.map((line) => [line['logged'], (line['undo'] as Line | null)?.['logged']])).toEqual([
      [true, undefined],
      [true, undefined],
      [true, true],
      [true, undefined],
    ]);
    expect([repaired.result, unread.result]).toMatchObject([{ value: { notLogged: 0 } }, { value: { notLogged: 0 } }]);
    expect(unread.files.written[LOG]).toBeUndefined();
  });
});
