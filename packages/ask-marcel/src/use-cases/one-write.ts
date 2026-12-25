import { parseBatch } from '../domain/batch-file.ts';
import type { ProcessMark } from '../domain/process-start.ts';
import { isOtherProcess, markIn } from '../domain/process-start.ts';
import type { Result } from '../domain/result.ts';
import { err } from '../domain/result.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import { BUSY_MS, busyText } from './apply-checks.ts';
import type { FileLockDeps, LockRefusal } from './file-lock.ts';
import { freeLock, takeLock } from './file-lock.ts';
import type { Processes } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';
import type { WriteApply } from './write-apply.ts';
import type { WriteUndo } from './write-undo.ts';

// One `write apply` or `write undo --apply` at a time in a workspace, by the lock file `.marcel/writes.lock`. The process id in
// a batch file is not enough: two starts can both read the file before one of them writes its id, and then each write goes to
// Microsoft 365 two times. The lock is for all batches, since two batches of one run can have the same line.

export type OneWriteDeps = FileLockDeps & { readonly processes: Processes; readonly home: string; readonly pid: number };

type Fields = Readonly<Record<string, unknown>>;

// A lock that another start makes or takes over at this moment is looked at again after half a second.
const TRIES = 3;

// The clock of another computer can be some hours ahead. A time that is further away is wrong, and must not hold the lock.
const AHEAD_MS = 86_400_000;

const isRecent = (deps: OneWriteDeps, at: unknown): boolean => {
  const age = deps.clock.now().getTime() - Date.parse(String(at));
  return age < BUSY_MS && age > -AHEAD_MS;
};

// The sign of life of a start that nobody can ask: it saves its batch file at least each 15 minutes.
const isSavedNow = async (deps: OneWriteDeps, { at, batch }: Fields): Promise<boolean> => {
  if (isRecent(deps, at)) return true;
  const text = await deps.files.readText(`${deps.home}/writes/${String(batch)}.json`);
  const read = text.ok ? parseBatch(text.value) : undefined;
  return read?.ok === true && read.value.apply !== null && isRecent(deps, read.value.apply.at);
};

// Does the start with these fields still work? A process id counts in its own place only, and after a restart another program
// can have it. Where the place or the start of the process cannot be compared, the last save tells.
const isHeldBy = async (deps: OneWriteDeps, fields: Fields): Promise<boolean> => {
  const pid = Number(fields['pid']);
  const kept = markIn(fields);
  if (fields['where'] !== (await deps.processes.placeHere?.())) return isSavedNow(deps, fields);
  if (!deps.processes.isRunning(pid)) return false;
  const now: ProcessMark | undefined = kept === undefined ? undefined : await deps.processes.startOf?.(pid);
  return now === undefined ? isSavedNow(deps, fields) : !isOtherProcess(kept, now);
};

const refused = (step: string, id: string, lock: string, refusal: LockRefusal): Result<never, StepError> => {
  if (refusal.kind === 'gone') return err({ step, cause: 'not-found', message: `no batch ${id}: run write plan first` });
  if (refusal.kind !== 'busy') return err({ step, cause: refusal.kind, message: `cannot make ${lock}: ${refusal.message}. Nothing is written` });
  const { pid, batch } = jsonFieldsOf(refusal.text);
  if (pid !== undefined) return err({ step, cause: 'busy', message: busyText(String(batch), Number(pid)) });
  return err({ step, cause: 'busy', message: 'another write apply or write undo starts or ends now. Nothing is written. Start the same command again in ten minutes' });
};

const alone = async <T>(deps: OneWriteDeps, step: string, id: string, write: () => Promise<Result<T, StepError>>): Promise<Result<T, StepError>> => {
  // The place is there also when the system does not tell the start.
  const mark = { where: await deps.processes.placeHere?.(), ...(await deps.processes.startOf?.(deps.pid)) };
  const path = `${deps.home}/writes.lock`;
  const text = JSON.stringify({ pid: deps.pid, at: deps.clock.now().toISOString(), batch: id, ...mark });
  const taken = await takeLock(deps, { path, text, tries: TRIES, isPatient: false, isHeld: async (fields) => isHeldBy(deps, fields) });
  if (!taken.ok) return refused(step, id, path, taken.error);
  const written = await write();
  await freeLock(deps, { path, text });
  return written;
};

export const createApplyAlone =
  (deps: OneWriteDeps, apply: WriteApply): WriteApply =>
  async (id, without) =>
    alone(deps, 'writeApply', id, async () => apply(id, without));

// The dry run of an undo changes nothing: it needs no lock.
export const createUndoAlone =
  (deps: OneWriteDeps, undo: WriteUndo): WriteUndo =>
  async (id, lines, isApplied) =>
    isApplied ? alone(deps, 'writeUndo', id, async () => undo(id, lines, true)) : undo(id, lines, false);
