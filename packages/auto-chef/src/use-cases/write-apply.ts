import type { Batch, FileLine, LineState } from '../domain/batch-file.ts';
import { isOpen } from '../domain/batch-file.ts';
import type { MailList } from '../domain/newer-mail.ts';
import { mailListArguments, readMailList, stayReason, unreadableMails } from '../domain/newer-mail.ts';
import { notesByConversation } from '../domain/reply-proof.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { Processes } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';
import { busyStop, configProblem, expiredStop, isBusy, prepared, readBatch, saveBatch } from './apply-checks.ts';
import { DRY_RUN_LIMIT_MS } from './dry-run.ts';
import { logWrites } from './write-log-file.ts';
import type { Stop } from './write-line.ts';
import { writeLine } from './write-line.ts';

// `write apply` writes the lines of a batch that the owner said yes to: the tasks, the calendar drafts, then the moves.
// Each line has a dry run first, and its write starts only when the dry run is the one of the plan. The batch file
// holds the state of each line before and after each write, so a run that stops can start again with no repeat.

export type WriteApplyDeps = {
  readonly files: Files;
  readonly processes: Processes;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly workspace: string;
  readonly home: string;
  readonly store: string;
  // The process id of this run: it goes in the batch file while the run writes it.
  readonly pid: number;
};

type LineView = { readonly n: number; readonly title: string };

export type WriteApplySummary = {
  readonly batch: string;
  readonly file: string;
  // The number of lines in each state.
  readonly counts: Readonly<Partial<Record<LineState, number>>>;
  // Each line with a run id of ask-marcel-office-write: `write undo` puts it back.
  readonly runs: ReadonlyArray<LineView & { readonly runId: string }>;
  // Each line that is not done and that the owner did not take out.
  readonly notDone: ReadonlyArray<LineView & { readonly state: LineState; readonly reason: string | null; readonly runId: string | null }>;
  // The written lines that are not in the write log yet: the next start adds them.
  readonly notLogged: number;
};

export type WriteApply = (id: string, without: ReadonlyArray<number>) => Promise<Result<WriteApplySummary, StepError>>;

// The new mails since the collect, read one time and only for a move.
const mailCheck = async (deps: WriteApplyDeps, batch: Batch): Promise<{ readonly list: MailList; readonly notes: ReadonlyMap<string, string> }> => {
  const run = await deps.processes.run(['ask-marcel-office-read', ...mailListArguments(batch.collectStartedAt)], {
    cwd: deps.workspace,
    timeoutMs: DRY_RUN_LIMIT_MS,
    wholeStdout: true,
  });
  const threads = await deps.files.readText(`${deps.store}/Mailbox/_meta/threads.jsonl`);
  return { list: run.ok ? readMailList(run.value.output) : unreadableMails(run.error.message), notes: notesByConversation(threads.ok ? threads.value : '') };
};

type Saver = (batch: Batch) => Promise<Result<Batch, StepError>>;

// Writes the open lines in their order and saves the file after each one. A stop gives the batch to save.
const writeAll = async (deps: WriteApplyDeps, start: Batch, save: Saver): Promise<Result<Batch, Stop>> => {
  let batch = start;
  let check: Awaited<ReturnType<typeof mailCheck>> | undefined;
  const open = start.lines.filter((one) => isOpen(one));
  for (const line of open) {
    if (line.kind === 'move') check ??= await mailCheck(deps, batch);
    const stay = check !== undefined && line.kind === 'move' ? stayReason(line, check.list, check.notes) : undefined;
    const written = await writeLine({ ...deps, batch, save, logged: async (one) => logWrites(deps, one) }, line, stay);
    if (!written.ok) return written;
    batch = written.value;
  }
  return ok(batch);
};

const countsOf = (batch: Batch): WriteApplySummary['counts'] => {
  const counts: Partial<Record<LineState, number>> = {};
  for (const line of batch.lines) counts[line.state] = (counts[line.state] ?? 0) + 1;
  return counts;
};

const summaryOf = (batch: Batch, file: string): WriteApplySummary => ({
  batch: batch.id,
  file,
  counts: countsOf(batch),
  runs: batch.lines.filter((line): line is FileLine & { readonly runId: string } => line.runId !== null).map(({ n, title, runId }) => ({ n, title, runId })),
  notDone: batch.lines.filter((line) => line.state !== 'done' && line.state !== 'left-out').map(({ n, title, state, reason, runId }) => ({ n, title, state, reason, runId })),
  notLogged: batch.lines.filter((line) => !line.logged && line.changes.length > 0).length,
});

// The checks before the first write, then the writes. The last save takes the lock away, after a stop too.
const applyAll = async (deps: WriteApplyDeps, batch: Batch, file: string): Promise<Result<Batch, StepError>> => {
  const save: Saver = async (one) => saveBatch(deps, file, one, true);
  const locked = await save(batch);
  if (!locked.ok) return locked;
  const start = await logWrites(deps, locked.value);
  const open = start.lines.filter((line) => isOpen(line));
  const config = open.length === 0 ? ok(undefined) : await configProblem(deps, open);
  const written = config.ok ? await writeAll(deps, start, save) : err({ error: config.error, batch: start });
  const last = await saveBatch(deps, file, written.ok ? written.value : written.error.batch, false);
  if (!written.ok) return err(written.error.error);
  return last;
};

export const createWriteApply =
  (deps: WriteApplyDeps): WriteApply =>
  async (id, without) => {
    const file = `${deps.home}/writes/${id}.json`;
    const expired = expiredStop(deps, id, 'run write plan again');
    if (expired !== undefined) return expired;
    const read = await readBatch(deps, id, file);
    if (!read.ok) return read;
    if (isBusy(deps, read.value)) return busyStop(read.value);
    const batch = await prepared(deps, read.value, without);
    if (!batch.ok) return batch;
    const applied = await applyAll(deps, batch.value, file);
    if (!applied.ok) return applied;
    const summary = summaryOf(applied.value, file);
    deps.logger.info('writes.applied', { done: summary.counts.done ?? 0, notDone: summary.notDone.length, notLogged: summary.notLogged });
    return ok(summary);
  };
