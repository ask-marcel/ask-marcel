import type { Batch, FileLine, LineState } from '../domain/batch-file.ts';
import { isOpen } from '../domain/batch-file.ts';
import type { MailList } from '../domain/newer-mail.ts';
import { mailListArguments, readMailList, stayReason, unreadableMails } from '../domain/newer-mail.ts';
import { notesByConversation } from '../domain/reply-proof.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { logLinesOf } from '../domain/write-log.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { Processes } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';
import { BATCH_STAMP, configProblem, isBusy, prepared, readBatch } from './apply-checks.ts';
import { DRY_RUN_LIMIT_MS } from './dry-run.ts';
import type { Stop } from './write-line.ts';
import { STEP, writeLine } from './write-line.ts';

// `write apply` writes the lines of a batch that the owner said yes to: the tasks, the calendar drafts, then the moves.
// Each line has a dry run first, and its write starts only when the dry run is the one of the plan. The batch file
// holds the state of each line before and after each write, so a run that stops can start again with no repeat.

const INDENT = 2;
const MS_IN_DAY = 86_400_000;
const KEEP_DAYS = 30;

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

const stop = (cause: string, message: string): Result<never, StepError> => err({ step: STEP, cause, message });

const timeOfStamp = (id: string): number => Date.parse(id.replace(BATCH_STAMP, '$1:$2:$3Z'));

const saveBatch = async (deps: WriteApplyDeps, file: string, batch: Batch, locked: boolean): Promise<Result<Batch, StepError>> => {
  const apply = locked ? { pid: deps.pid, at: deps.clock.now().toISOString() } : null;
  const saved = await deps.files.writeText(file, `${JSON.stringify({ ...batch, apply }, undefined, INDENT)}\n`);
  return saved.ok ? ok({ ...batch, apply }) : stop(saved.error.kind, saved.error.message);
};

const LOG = 'writes.jsonl';

// Adds the lines of the written lines that are not in the log. A log that cannot be read is not written again: its
// lines would be lost. The batch file says which lines are not logged, and the next start adds them.
const logged = async (deps: WriteApplyDeps, batch: Batch): Promise<Batch> => {
  const missing = batch.lines.filter((line) => !line.logged && line.changes.length > 0);
  if (missing.length === 0) return batch;
  const path = `${deps.home}/${LOG}`;
  const read = await deps.files.readText(path);
  if (!read.ok && read.error.kind !== 'not-found') return batch;
  const before = read.ok ? read.value : '';
  const lines = missing.flatMap((line) => logLinesOf(line, batch.id, line.writtenAt ?? deps.clock.now().toISOString()));
  const separator = before === '' || before.endsWith('\n') ? '' : '\n';
  const text = before + separator + lines.map((line) => `${JSON.stringify(line)}\n`).join('');
  const written = await deps.files.writeText(path, text);
  if (!written.ok) return batch;
  return { ...batch, lines: batch.lines.map((line) => (missing.includes(line) ? { ...line, logged: true } : line)) };
};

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
    const written = await writeLine({ ...deps, batch, save, logged: async (one) => logged(deps, one) }, line, stay);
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
  const start = await logged(deps, locked.value);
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
    if (deps.clock.now().getTime() - timeOfStamp(id) > KEEP_DAYS * MS_IN_DAY) return stop('expired', `the batch ${id} is older than ${KEEP_DAYS} days: run write plan again`);
    const read = await readBatch(deps, id, file);
    if (!read.ok) return read;
    if (isBusy(deps, read.value)) {
      const message = `a write apply of the batch ${id} runs now (process ${read.value.apply?.pid}). Wait for its end, then start the same command again`;
      return stop('busy', message);
    }
    const batch = await prepared(deps, read.value, without);
    if (!batch.ok) return batch;
    const applied = await applyAll(deps, batch.value, file);
    if (!applied.ok) return applied;
    const summary = summaryOf(applied.value, file);
    deps.logger.info('writes.applied', { done: summary.counts.done ?? 0, notDone: summary.notDone.length, notLogged: summary.notLogged });
    return ok(summary);
  };
