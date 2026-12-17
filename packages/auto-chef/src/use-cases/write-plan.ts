import type { PlannedMove } from '../domain/move-list.ts';
import { parseMoveList } from '../domain/move-list.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { runStamp } from '../domain/run-stamp.ts';
import type { AskedLine, BatchLine } from '../domain/write-batch.ts';
import { argumentsOf, askedLinesOf, inputOf, lineOf, readDryRun, refusedTarget } from '../domain/write-batch.ts';
import type { AskedWrite } from '../domain/write-ops.ts';
import { parseWriteOps } from '../domain/write-ops.ts';
import { writeTable } from '../domain/write-table.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { Processes } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';
import { readCollect } from './read-collect.ts';
import { writeFiles } from './write-files.ts';

// `write plan` collects the writes of a run in one batch: the tasks and the calendar drafts of the drafters, and the
// moves of `plan`. It starts each command with `--dry-run` only, so it changes nothing in Microsoft 365.

const STEP = 'writePlan';
const TOOL = 'ask-marcel-office-write';
const DRY_RUN_LIMIT_MS = 120_000;
const INDENT = 2;

export type WritePlanDeps = {
  readonly files: Files;
  readonly processes: Processes;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly workspace: string;
  readonly home: string;
};

export type WritePlanSummary = {
  // The id of the batch, its file and its table for the owner. Null when the run has nothing to write.
  readonly batch: string | null;
  readonly file: string | null;
  readonly table: string | null;
  readonly planned: number;
  readonly refused: ReadonlyArray<{ readonly n: number; readonly title: string; readonly reason: string | null }>;
};

export type WritePlan = (collectFile: string) => Promise<Result<WritePlanSummary, StepError>>;

const stop = (cause: string, message: string): Result<never, StepError> => err({ step: STEP, cause, message });

const movesOf = async (files: Files, path: string): Promise<Result<ReadonlyArray<PlannedMove>, StepError>> => {
  const text = await files.readText(path);
  if (!text.ok) return stop(text.error.kind, `no move list of the run: run plan first (${text.error.message})`);
  const moves = parseMoveList(text.value);
  return moves === undefined ? stop('invalid-moves', `${path} is not a move list of plan: run plan again`) : ok(moves);
};

// The writes of one group of the drafters. A group with no `ops.json` has only drafts.
const groupWrites = async (files: Files, path: string): Promise<Result<ReadonlyArray<AskedWrite>, StepError>> => {
  const text = await files.readText(path);
  if (!text.ok) return text.error.kind === 'not-found' ? ok([]) : stop(text.error.kind, text.error.message);
  const writes = parseWriteOps(text.value);
  return writes.ok ? writes : stop('invalid-ops', `${path}: ${writes.error.message}`);
};

const allWrites = async (files: Files, folder: string): Promise<Result<ReadonlyArray<AskedWrite>, StepError>> => {
  const entries = await files.listEntries(folder);
  if (!entries.ok) return entries.error.kind === 'not-found' ? ok([]) : stop(entries.error.kind, entries.error.message);
  const writes: AskedWrite[] = [];
  const groups = entries.value.filter((entry) => entry.isFolder);
  for (const group of groups) {
    const found = await groupWrites(files, `${folder}/${group.name}/ops.json`);
    if (!found.ok) return found;
    writes.push(...found.value);
  }
  return ok(writes);
};

// The dry run of one line. A refusal is a line of the batch. No sign-in, or no answer, stops the run.
const dryRunOf = async (deps: WritePlanDeps, line: AskedLine, folder: string): Promise<Result<BatchLine, StepError>> => {
  const target = refusedTarget(line);
  if (target !== undefined) return ok(lineOf(line, { kind: 'refused', reason: target }));
  const input = inputOf(line, folder);
  const saved = await writeFiles(deps.files, STEP, input === undefined ? [] : [[input.path, input.text]]);
  if (!saved.ok) return saved;
  const command = [TOOL, ...argumentsOf(line, folder), '--dry-run', '--output=json'];
  const run = await deps.processes.run(command, { cwd: deps.workspace, timeoutMs: DRY_RUN_LIMIT_MS, wholeStdout: true });
  const place = `line ${line.n} (${line.command})`;
  if (!run.ok) return stop(run.error.kind, `${place}: ${run.error.message}`);
  const answer = readDryRun(run.value.output);
  return answer.kind === 'stopped' ? stop('no-dry-run', `${place}: ${answer.message}`) : ok(lineOf(line, answer));
};

// One line after the other: the write tool reads its token and Microsoft 365 in each start.
const dryRunAll = async (deps: WritePlanDeps, asked: ReadonlyArray<AskedLine>, folder: string): Promise<Result<ReadonlyArray<BatchLine>, StepError>> => {
  const lines: BatchLine[] = [];
  for (const one of asked) {
    const line = await dryRunOf(deps, one, folder);
    if (!line.ok) return line;
    lines.push(line.value);
  }
  return ok(lines);
};

const askedOf = async (files: Files, run: string): Promise<Result<ReadonlyArray<AskedLine>, StepError>> => {
  const moves = await movesOf(files, `${run}/moves.json`);
  if (!moves.ok) return moves;
  const writes = await allWrites(files, `${run}/writes`);
  return writes.ok ? ok(askedLinesOf(writes.value, moves.value)) : writes;
};

export const createWritePlan =
  (deps: WritePlanDeps): WritePlan =>
  async (collectFile) => {
    const collected = await readCollect(deps.files, collectFile);
    if (!collected.ok) return collected;
    const { startedAt, endedAt: collectedAt } = collected.value.record;
    const run = `${deps.home}/runs/${runStamp(new Date(startedAt))}`;
    const asked = await askedOf(deps.files, run);
    if (!asked.ok) return asked;
    const lines = await dryRunAll(deps, asked.value, `${run}/writes`);
    if (!lines.ok) return lines;
    const refused = lines.value.filter((line) => line.state === 'refused').map(({ n, title, reason }) => ({ n, title, reason }));
    const planned = lines.value.length - refused.length;
    if (lines.value.length === 0) return ok({ batch: null, file: null, table: null, planned, refused });
    const id = runStamp(deps.clock.now());
    const [file, table] = [`${deps.home}/writes/${id}.json`, `${run}/write-batch.md`];
    const batch = { version: 1, id, run, collectedAt, lines: lines.value };
    const written = await writeFiles(deps.files, STEP, [
      [file, `${JSON.stringify(batch, undefined, INDENT)}\n`],
      [table, writeTable(id, lines.value)],
    ]);
    if (!written.ok) return written;
    deps.logger.info('writes.planned', { planned, refused: refused.length });
    return ok({ batch: id, file, table, planned, refused });
  };
