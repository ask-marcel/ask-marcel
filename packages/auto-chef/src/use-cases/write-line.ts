import type { Batch, FileLine } from '../domain/batch-file.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { WriteAnswer } from '../domain/write-answer.ts';
import { readWriteAnswer } from '../domain/write-answer.ts';
import { argumentsOf } from '../domain/write-batch.ts';
import { dryRunOf, TOOL } from './dry-run.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Processes } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';

// One line of `write apply`: its dry run, the state started in the batch file, its write, the log, and its final state.

export const STEP = 'writeApply';
// A move of many messages, or a slow Microsoft 365: each Graph request has its own limit of 60 seconds.
const WRITE_LIMIT_MS = 600_000;

// A stop of the run, and the batch that the last save must hold.
export type Stop = { readonly error: StepError; readonly batch: Batch };

export type LineDeps = {
  readonly files: Files;
  readonly processes: Processes;
  readonly clock: Clock;
  readonly workspace: string;
  // The batch as it is in the file before this line.
  readonly batch: Batch;
  readonly save: (batch: Batch) => Promise<Result<Batch, StepError>>;
  readonly logged: (batch: Batch) => Promise<Batch>;
};

const withLine = (batch: Batch, line: FileLine): Batch => ({ ...batch, lines: batch.lines.map((one) => (one.n === line.n ? line : one)) });

const placeOf = (line: FileLine): string => `line ${line.n} (${line.command})`;

// The line keeps its state: no write started, or the answer proves that nothing changed.
const stopAt = (deps: LineDeps, line: FileLine, cause: string, reason: string): Result<never, Stop> => {
  const done = deps.batch.lines.filter((one) => one.state === 'done').length;
  const message = `${placeOf(line)}: ${reason}. Lines done: ${done}. Start the same command again to go on`;
  return err({ error: { step: STEP, cause, message }, batch: deps.batch });
};

const stayed = async (deps: LineDeps, line: FileLine, reason: string): Promise<Result<Batch, Stop>> => {
  const saved = await deps.save(withLine(deps.batch, { ...line, state: 'stayed', reason }));
  return saved.ok ? saved : stopAt(deps, line, saved.error.cause, saved.error.message);
};

const answerOf = async (deps: LineDeps, line: FileLine): Promise<Result<WriteAnswer, Stop>> => {
  const command = [TOOL, ...argumentsOf(line, `${deps.batch.run}/writes`), '--output=json'];
  const run = await deps.processes.run(command, { cwd: deps.workspace, timeoutMs: WRITE_LIMIT_MS, wholeStdout: true });
  if (run.ok) return ok(readWriteAnswer(run.value.output));
  // A write that passed its time limit can have changed the item.
  if (run.error.kind === 'timed-out') return ok({ kind: 'written', state: 'unknown', runId: null, reason: `${run.error.message}: look at the item`, changes: [] });
  return stopAt(deps, line, run.error.kind, run.error.message);
};

// The real write. The file says started while it runs: a stop in the middle shows the line as unknown.
const written = async (deps: LineDeps, line: FileLine, started: Batch): Promise<Result<Batch, Stop>> => {
  const answer = await answerOf(deps, line);
  if (!answer.ok) return answer;
  if (answer.value.kind === 'stopped') return stopAt(deps, line, 'no-answer', answer.value.message);
  const { state, runId, reason, changes } = answer.value;
  const line2: FileLine = { ...line, state, runId, reason, changes, writtenAt: deps.clock.now().toISOString(), logged: false };
  const saved = await deps.save(await deps.logged(withLine(started, line2)));
  if (saved.ok) return saved;
  const proof = runId === null ? `has the state ${state} with no run id` : `is written with the run id ${runId}`;
  const message = `${placeOf(line)} ${proof}, but its state is not saved: ${saved.error.message}. The next start shows it as unknown`;
  return err({ error: { step: STEP, cause: saved.error.cause, message }, batch: started });
};

// `stay`: why a move must not start (a newer mail in its thread). A dry run that is not the one of the plan keeps the
// item as it is: the owner said yes to the plan.
export const writeLine = async (deps: LineDeps, line: FileLine, stay: string | undefined): Promise<Result<Batch, Stop>> => {
  if (stay !== undefined) return stayed(deps, line, stay);
  const dry = await dryRunOf(deps, line, `${deps.batch.run}/writes`);
  if (!dry.ok) return stopAt(deps, line, dry.error.cause, dry.error.message);
  if (dry.value.kind === 'stopped') return stopAt(deps, line, 'no-answer', dry.value.message);
  if (dry.value.kind === 'refused') return stayed(deps, line, dry.value.reason);
  if (JSON.stringify(dry.value.before) !== JSON.stringify(line.before)) return stayed(deps, line, 'the item changed after write plan');
  const started = await deps.save(withLine(deps.batch, { ...line, state: 'started' }));
  return started.ok ? written(deps, line, started.value) : stopAt(deps, line, started.error.cause, started.error.message);
};
