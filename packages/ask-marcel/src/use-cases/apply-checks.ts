import type { Batch, FileLine } from '../domain/batch-file.ts';
import { isDatedAdd, isOpen, leaveOut, parseBatch, repeatOf, resumed } from '../domain/batch-file.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { commandsOff } from '../domain/write-answer.ts';
import { DRY_RUN_LIMIT_MS, TOOL } from './dry-run.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Processes } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';
import { STEP } from './write-line.ts';

// The checks of `write apply` before its first write: the batch file, the lock of a run that writes it now, the lines
// of --without, the repeats of a different batch, and the commands that are off.

const MS_IN_MINUTE = 60_000;
const MS_IN_DAY = 86_400_000;
// The write tool keeps the undo of a run 30 days.
const KEEP_DAYS = 30;
const INDENT = 2;
// A write apply saves the batch file at least each 15 minutes: a dry run and a write are each shorter.
export const BUSY_MS = 15 * MS_IN_MINUTE;
// The id of a batch and the name of a run folder: a time in UTC with no `:`.
export const BATCH_STAMP = /^(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2})Z$/;

export type CheckDeps = {
  readonly files: Files;
  readonly processes: Processes;
  readonly clock: Clock;
  readonly workspace: string;
  readonly home: string;
  readonly pid: number;
};

const stop = (cause: string, message: string): Result<never, StepError> => err({ step: STEP, cause, message });

const timeOfStamp = (id: string): number => Date.parse(id.replace(BATCH_STAMP, '$1:$2:$3Z'));

// A batch older than the undo of the write tool. `next` says what the owner can do.
export const expiredStop = (deps: Pick<CheckDeps, 'clock'>, id: string, next: string): Result<never, StepError> | undefined =>
  deps.clock.now().getTime() - timeOfStamp(id) > KEEP_DAYS * MS_IN_DAY ? stop('expired', `the batch ${id} is older than ${KEEP_DAYS} days: ${next}`) : undefined;

// `locked`: the file names this process while it writes the batch.
export const saveBatch = async (deps: CheckDeps, file: string, batch: Batch, locked: boolean): Promise<Result<Batch, StepError>> => {
  const apply = locked ? { pid: deps.pid, at: deps.clock.now().toISOString() } : null;
  const saved = await deps.files.writeText(file, `${JSON.stringify({ ...batch, apply }, undefined, INDENT)}\n`);
  return saved.ok ? ok({ ...batch, apply }) : stop(saved.error.kind, saved.error.message);
};

// The input files of a line go in the run folder: it must be a run of this workspace.
const batchProblem = (deps: CheckDeps, id: string, batch: Batch): string | undefined => {
  if (batch.id !== id) return `the file has the id ${batch.id}`;
  const runs = `${deps.home}/runs/`;
  return batch.run.startsWith(runs) && BATCH_STAMP.test(batch.run.slice(runs.length)) ? undefined : 'the run folder is not in this workspace';
};

const invalid = (file: string, problem: string): Result<never, StepError> => stop('invalid-batch', `${file}: ${problem}. Run write plan again`);

export const readBatch = async (deps: CheckDeps, id: string, file: string): Promise<Result<Batch, StepError>> => {
  const text = await deps.files.readText(file);
  if (!text.ok)
    return text.error.kind === 'not-found' ? stop('not-found', `no batch ${id}: run write plan first (${text.error.message})`) : stop(text.error.kind, text.error.message);
  const batch = parseBatch(text.value);
  if (!batch.ok) return invalid(file, batch.error.message);
  const problem = batchProblem(deps, id, batch.value);
  return problem === undefined ? batch : invalid(file, problem);
};

type Applying = Batch & { readonly apply: NonNullable<Batch['apply']> };

// A process id can name a different program after a restart: a lock with an old time is not a lock.
export const isBusy = (deps: CheckDeps, batch: Batch): batch is Applying => {
  const { apply } = batch;
  if (apply === null) return false;
  const recent = deps.clock.now().getTime() - Date.parse(apply.at) < BUSY_MS;
  return recent && apply.pid !== deps.pid && deps.processes.isRunning(apply.pid);
};

export const busyText = (id: string, pid: number): string =>
  `a write apply or a write undo of the batch ${id} runs now (process ${pid}). Wait for its end, then start the same command again`;

export const busyStop = (batch: Applying): Result<never, StepError> => stop('busy', busyText(batch.id, batch.apply.pid));

// The other batches of the workspace. A file that is not a batch of this version was never applied.
const otherBatches = async (deps: CheckDeps, batch: Batch): Promise<Result<ReadonlyArray<Batch>, StepError>> => {
  const folder = `${deps.home}/writes`;
  const entries = await deps.files.listEntries(folder);
  if (!entries.ok) return entries.error.kind === 'not-found' ? ok([]) : stop(entries.error.kind, entries.error.message);
  const names = entries.value.map((entry) => entry.name).filter((name) => name.endsWith('.json') && name !== `${batch.id}.json`);
  const others: Batch[] = [];
  for (const name of names) {
    const text = await deps.files.readText(`${folder}/${name}`);
    if (!text.ok) return stop(text.error.kind, text.error.message);
    const other = parseBatch(text.value);
    if (other.ok) others.push(other.value);
  }
  return ok(others);
};

// The batch of this start: a write with no answer is unknown, the lines of --without are out, and a repeat is refused.
export const prepared = async (deps: CheckDeps, read: Batch, without: ReadonlyArray<number>): Promise<Result<Batch, StepError>> => {
  const left = leaveOut(resumed(read), without);
  if (!left.ok) return stop('wrong-lines', left.error.message);
  const others = await otherBatches(deps, left.value);
  if (!others.ok) return others;
  const ofRun = others.value.filter((other) => other.run === read.run);
  const lines = left.value.lines.map((line): FileLine => {
    const batches = isDatedAdd(line) ? others.value : ofRun;
    const repeat = isOpen(line) ? repeatOf(line, batches) : undefined;
    return repeat === undefined ? line : { ...line, state: 'refused', reason: repeat };
  });
  return ok({ ...left.value, lines });
};

const NOTHING = 'Nothing is written.';

// Each command of the lines to write must be on: a command that is off would stop the run in the middle.
export const configProblem = async (deps: CheckDeps, open: ReadonlyArray<FileLine>): Promise<Result<undefined, StepError>> => {
  const run = await deps.processes.run([TOOL, 'config', '--list', '--output=json'], { cwd: deps.workspace, timeoutMs: DRY_RUN_LIMIT_MS, wholeStdout: true });
  if (!run.ok) return stop(run.error.kind, `${TOOL}: ${run.error.message}. ${NOTHING}`);
  const needed = [...new Set(open.map((line) => line.command))];
  const off = commandsOff(run.value.output, needed);
  if (off === undefined) return stop('no-config', `${TOOL} gave no list of its commands. ${NOTHING}`);
  if (off.length === 0) return ok(undefined);
  const named = off.map((command) => {
    const numbers = open.filter((line) => line.command === command).map((line) => line.n);
    return `${command} (line${numbers.length === 1 ? '' : 's'} ${numbers.join(', ')})`;
  });
  return stop('command-off', `${TOOL} has these commands off: ${named.join(', ')}. ${NOTHING}`);
};
