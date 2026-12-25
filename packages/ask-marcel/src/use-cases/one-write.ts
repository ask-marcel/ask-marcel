import { parseBatch } from '../domain/batch-file.ts';
import type { Result } from '../domain/result.ts';
import { err } from '../domain/result.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import { BUSY_MS, busyText } from './apply-checks.ts';
import type { FileLockDeps, LockRefusal } from './file-lock.ts';
import { freeLock, takeLock } from './file-lock.ts';
import type { HolderDeps, LockFields } from './lock-holder.ts';
import { isHolding, isRecent, ownFields } from './lock-holder.ts';
import type { StepError } from './ports/step-error.ts';
import type { WriteApply } from './write-apply.ts';
import type { WriteUndo } from './write-undo.ts';

// One `write apply` or `write undo --apply` at a time in a workspace, by the lock file `.marcel/writes.lock`. The process id in
// a batch file is not enough: two starts can both read the file before one of them writes its id, and then each write goes to
// Microsoft 365 two times. The lock is for all batches, since two batches of one run can have the same line.

export type OneWriteDeps = FileLockDeps & HolderDeps & { readonly home: string };

// A lock that another start makes or takes over at this moment is looked at again after half a second.
const TRIES = 3;

// The sign of life of a start that nobody can ask: it saves its batch file at least each 15 minutes.
const isSavedNow = async (deps: OneWriteDeps, { at, batch }: LockFields): Promise<boolean> => {
  if (isRecent(deps, at, BUSY_MS)) return true;
  const text = await deps.files.readText(`${deps.home}/writes/${String(batch)}.json`);
  const read = text.ok ? parseBatch(text.value) : undefined;
  return read?.ok === true && read.value.apply !== null && isRecent(deps, read.value.apply.at, BUSY_MS);
};

const refused = (step: string, id: string, lock: string, refusal: LockRefusal): Result<never, StepError> => {
  if (refusal.kind === 'gone') return err({ step, cause: 'not-found', message: `no batch ${id}: run write plan first` });
  if (refusal.kind !== 'busy') return err({ step, cause: refusal.kind, message: `cannot make ${lock}: ${refusal.message}. Nothing is written` });
  const { pid, batch } = jsonFieldsOf(refusal.text);
  if (pid !== undefined) return err({ step, cause: 'busy', message: busyText(String(batch), Number(pid)) });
  return err({ step, cause: 'busy', message: 'another write apply or write undo starts or ends now. Nothing is written. Start the same command again in ten minutes' });
};

const alone = async <T>(deps: OneWriteDeps, step: string, id: string, write: () => Promise<Result<T, StepError>>): Promise<Result<T, StepError>> => {
  const path = `${deps.home}/writes.lock`;
  const text = JSON.stringify({ ...(await ownFields(deps)), batch: id });
  const taken = await takeLock(deps, { path, text, tries: TRIES, isPatient: false, isHeld: async (fields) => isHolding(deps, fields, async () => isSavedNow(deps, fields)) });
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
