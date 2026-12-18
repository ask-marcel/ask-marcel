import type { Batch, FileLine, LineChange, LineState, UndoItem } from '../domain/batch-file.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { UndoAnswer } from '../domain/undo-line.ts';
import { afterUndo, hasNoUndo, isUndoable, readUndoAnswer } from '../domain/undo-line.ts';
import { busyStop, expiredStop, isBusy, readBatch, saveBatch } from './apply-checks.ts';
import { TOOL } from './dry-run.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { Processes } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';
import { logUndos, logWrites } from './write-log-file.ts';

// `write undo` puts back the lines of a batch: `undo <runId>` of the write tool for each line with a run id, the last
// line first. With no `--apply` it shows the undo and changes nothing. The write tool checks each change before it
// puts it back, so the undo of a line can start again after a stop.

const STEP = 'writeUndo';
// The undo of a large move, or a slow Microsoft 365: each Graph request has its own limit of 60 seconds.
const UNDO_LIMIT_MS = 600_000;

export type WriteUndoDeps = {
  readonly files: Files;
  readonly processes: Processes;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly workspace: string;
  readonly home: string;
  // The process id of this run: it goes in the batch file while the run changes it.
  readonly pid: number;
};

type LineView = { readonly n: number; readonly title: string; readonly kind: FileLine['kind']; readonly state: LineState; readonly reason: string | null };

export type WriteUndoSummary = {
  readonly batch: string;
  readonly file: string;
  readonly applied: boolean;
  // Each line with a run id, the last line first. `complete`: each item is back (or will be back, in the dry run).
  readonly lines: ReadonlyArray<LineView & { readonly runId: string | null; readonly complete: boolean; readonly items: ReadonlyArray<UndoItem> }>;
  // Each line that possibly changed Microsoft 365 and that has no run id: the owner looks at the item.
  readonly noUndo: ReadonlyArray<LineView & { readonly before: ReadonlyArray<unknown>; readonly changes: ReadonlyArray<LineChange> }>;
  // The lines whose undo is not in the write log yet: the next start adds them.
  readonly notLogged: number;
};

export type WriteUndo = (id: string, lines: ReadonlyArray<number>, apply: boolean) => Promise<Result<WriteUndoSummary, StepError>>;

type Stop = { readonly error: StepError; readonly batch: Batch };
type Done = { readonly line: FileLine; readonly complete: boolean; readonly reason: string | null; readonly items: ReadonlyArray<UndoItem> };

const stop = (cause: string, message: string): Result<never, StepError> => err({ step: STEP, cause, message });
const asUndo = <T>(result: Result<T, StepError>): Result<T, StepError> => (result.ok ? result : err({ ...result.error, step: STEP }));

const withLine = (batch: Batch, line: FileLine): Batch => ({ ...batch, lines: batch.lines.map((one) => (one.n === line.n ? line : one)) });
const placeOf = (line: FileLine): string => `line ${line.n} (undo of ${line.runId})`;

// The line keeps its state: the undo did not start, or no sign-in refused it before a change.
const stopAt = (batch: Batch, line: FileLine, cause: string, reason: string): Result<never, Stop> => {
  const undone = batch.lines.filter((one) => one.state === 'undone').length;
  return err({ error: { step: STEP, cause, message: `${placeOf(line)}: ${reason}. Lines undone: ${undone}. Start the same command again to go on` }, batch });
};

const answerOf = async (deps: WriteUndoDeps, line: FileLine, apply: boolean, batch: Batch): Promise<Result<Exclude<UndoAnswer, { readonly kind: 'stopped' }>, Stop>> => {
  const command = [TOOL, 'undo', String(line.runId), ...(apply ? ['--apply'] : []), '--output=json'];
  const run = await deps.processes.run(command, { cwd: deps.workspace, timeoutMs: UNDO_LIMIT_MS, wholeStdout: true });
  // An undo that passed its time limit possibly put back a part: the next start does it again.
  if (!run.ok) return run.error.kind === 'timed-out' ? ok({ kind: 'unknown', reason: run.error.message }) : stopAt(batch, line, run.error.kind, run.error.message);
  const answer = readUndoAnswer(run.value.output, apply);
  return answer.kind === 'stopped' ? stopAt(batch, line, 'no-answer', answer.message) : ok(answer);
};

const viewOf = (line: FileLine, done: Omit<Done, 'line'>): WriteUndoSummary['lines'][number] => ({
  n: line.n,
  title: line.title,
  kind: line.kind,
  state: line.state,
  reason: done.reason,
  runId: line.runId,
  complete: done.complete,
  items: done.items,
});

const dryViewOf = (answer: Exclude<UndoAnswer, { readonly kind: 'stopped' }>): Omit<Done, 'line'> => {
  if (answer.kind === 'answered') return answer;
  if (answer.kind === 'all-undone') return { complete: true, reason: 'the write tool had put it back before', items: [] };
  return { complete: false, reason: answer.reason, items: [] };
};

// The dry run: the answer of the write tool for each line, and no change to the file.
const showAll = async (deps: WriteUndoDeps, batch: Batch, targets: ReadonlyArray<FileLine>): Promise<Result<WriteUndoSummary['lines'], StepError>> => {
  const views: Array<WriteUndoSummary['lines'][number]> = [];
  for (const line of targets) {
    const answer = await answerOf(deps, line, false, batch);
    if (!answer.ok) return err(answer.error.error);
    views.push(viewOf(line, dryViewOf(answer.value)));
  }
  return ok(views);
};

type Saver = (batch: Batch) => Promise<Result<Batch, StepError>>;

// One line: the state undoing in the file, the undo, the write log, and the state after it.
const undoLine = async (deps: WriteUndoDeps, batch: Batch, line: FileLine, save: Saver): Promise<Result<Batch, Stop>> => {
  const started = await save(withLine(batch, { ...line, state: 'undoing' }));
  if (!started.ok) return stopAt(batch, line, started.error.cause, started.error.message);
  const answer = await answerOf(deps, line, true, batch);
  if (!answer.ok) return answer;
  const after = afterUndo(line, answer.value, deps.clock.now().toISOString());
  const saved = await save(await logUndos(deps, withLine(started.value, after)));
  if (saved.ok) return saved;
  const message = `${placeOf(line)} has the state ${after.state}, but it is not saved: ${saved.error.message}. The next start does its undo again`;
  return err({ error: { step: STEP, cause: saved.error.cause, message }, batch: started.value });
};

const undoAll = async (deps: WriteUndoDeps, start: Batch, targets: ReadonlyArray<FileLine>, save: Saver): Promise<Result<Batch, Stop>> => {
  let batch = start;
  for (const line of targets) {
    const done = await undoLine(deps, batch, line, save);
    if (!done.ok) return done;
    batch = done.value;
  }
  return ok(batch);
};

// The lock, the missing lines of the write log, the undos, and the last save with no lock, after a stop too.
const applyAll = async (deps: WriteUndoDeps, batch: Batch, file: string, targets: ReadonlyArray<FileLine>): Promise<Result<Batch, StepError>> => {
  const save: Saver = async (one) => asUndo(await saveBatch(deps, file, one, true));
  const locked = await save(batch);
  if (!locked.ok) return locked;
  const start = await logUndos(deps, await logWrites(deps, locked.value));
  const undone = await undoAll(deps, start, targets, save);
  const last = asUndo(await saveBatch(deps, file, undone.ok ? undone.value : undone.error.batch, false));
  return undone.ok ? last : err(undone.error.error);
};

const chosen = (batch: Batch, numbers: ReadonlyArray<number>): Result<ReadonlyArray<FileLine>, StepError> => {
  const missing = numbers.find((n) => batch.lines.every((line) => line.n !== n));
  if (missing !== undefined) return stop('wrong-lines', `the batch has no line ${missing}`);
  return ok(numbers.length === 0 ? batch.lines : batch.lines.filter((line) => numbers.includes(line.n)));
};

const noUndoOf = (lines: ReadonlyArray<FileLine>): WriteUndoSummary['noUndo'] =>
  lines.filter((line) => hasNoUndo(line)).map(({ n, title, kind, state, reason, before, changes }) => ({ n, title, kind, state, reason, before, changes }));

const notLoggedOf = (batch: Batch): number => batch.lines.filter((line) => line.undo !== null && !line.undo.logged).length;

const appliedViews = (batch: Batch, targets: ReadonlyArray<FileLine>): WriteUndoSummary['lines'] =>
  targets.map((target) => {
    const line = batch.lines.find((one) => one.n === target.n) ?? target;
    return viewOf(line, { complete: line.state === 'undone', reason: line.undo?.reason ?? null, items: line.undo?.items ?? [] });
  });

const summaryOf = async (deps: WriteUndoDeps, batch: Batch, file: string, apply: boolean, selected: ReadonlyArray<FileLine>): Promise<Result<WriteUndoSummary, StepError>> => {
  const targets = selected.filter((line) => isUndoable(line)).toSorted((one, other) => other.n - one.n);
  const head = { batch: batch.id, file, applied: apply, noUndo: noUndoOf(selected) };
  if (!apply) {
    const lines = await showAll(deps, batch, targets);
    return lines.ok ? ok({ ...head, lines: lines.value, notLogged: notLoggedOf(batch) }) : lines;
  }
  const applied = await applyAll(deps, batch, file, targets);
  return applied.ok ? ok({ ...head, lines: appliedViews(applied.value, targets), notLogged: notLoggedOf(applied.value) }) : applied;
};

export const createWriteUndo =
  (deps: WriteUndoDeps): WriteUndo =>
  async (id, numbers, apply) => {
    const file = `${deps.home}/writes/${id}.json`;
    const expired = expiredStop(deps, id, 'the write tool keeps an undo 30 days only');
    if (expired !== undefined) return asUndo(expired);
    const read = asUndo(await readBatch(deps, id, file));
    if (!read.ok) return read;
    if (isBusy(deps, read.value)) return asUndo(busyStop(read.value));
    const selected = chosen(read.value, numbers);
    if (!selected.ok) return selected;
    const summary = await summaryOf(deps, read.value, file, apply, selected.value);
    if (!summary.ok) return summary;
    const { lines, noUndo, notLogged } = summary.value;
    const undone = lines.filter((line) => line.complete).length;
    deps.logger.info('writes.undone', { undone: apply ? undone : 0, notUndone: lines.length - undone, noUndo: noUndo.length, notLogged });
    return summary;
  };
