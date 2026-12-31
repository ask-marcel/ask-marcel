import type { Result } from '../domain/result.ts';
import { err } from '../domain/result.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { FileLock, FileLockDeps, LockRefusal } from './file-lock.ts';
import { freeLock, takeLock } from './file-lock.ts';
import type { HolderDeps } from './lock-holder.ts';
import { isHolding, isRecent, ownFields } from './lock-holder.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';

// A short piece of work that reads a file, changes it and writes it whole. Two starts at the same moment would both read the
// old file, and the second would write over the change of the first. So one works at a time, and the next one waits.

export type Alone = <T>(work: () => Promise<Result<T, StepError>>) => Promise<Result<T, StepError>>;

export type AloneDeps = FileLockDeps &
  HolderDeps & {
    readonly files: Pick<Files, 'writeText'>;
    readonly home: string;
    // The lock file is `.marcel/<name>.lock`.
    readonly name: string;
    // The step of the errors.
    readonly step: string;
    // How often it looks if the lock is free, half a second apart. Not there: for twenty seconds.
    readonly tries?: number;
  };

// Twenty seconds. The work of one start takes less than one.
const TRIES = 40;
const LIMIT_MS = 600_000;

const refused = ({ step }: AloneDeps, path: string, refusal: LockRefusal): Result<never, StepError> => {
  if (refusal.kind !== 'busy') return err({ step, cause: refusal.kind, message: `cannot make ${path}: ${refusal.message}. Nothing is changed` });
  const { pid } = jsonFieldsOf(refusal.text);
  if (pid !== undefined)
    return err({ step, cause: 'busy', message: `another start of Ask Marcel works on this now (process ${Number(pid)}). Nothing is changed. Start the same command again` });
  return err({ step, cause: 'busy', message: 'another start of Ask Marcel begins or ends now. Nothing is changed. Start the same command again in ten minutes' });
};

// A new workspace has no folder for the lock yet: a small file makes it.
const takeInNew = async (deps: AloneDeps, lock: FileLock): Promise<Result<true, LockRefusal>> => {
  const first = `${lock.path}.${deps.pid}`;
  await deps.files.writeText(first, '');
  const taken = await takeLock(deps, lock);
  await deps.files.remove(first);
  return taken;
};

// Has another start this work now? A lock of a start that is gone says no.
export const isAtWork = async (deps: HolderDeps & { readonly files: Pick<Files, 'readText'>; readonly home: string; readonly name: string }): Promise<boolean> => {
  const text = await deps.files.readText(`${deps.home}/${deps.name}.lock`);
  const fields = jsonFieldsOf(text.ok ? text.value : '');
  return fields['pid'] !== undefined && isHolding(deps, fields, async () => isRecent(deps, fields['at'], LIMIT_MS));
};

export const createAlone =
  (deps: AloneDeps): Alone =>
  async (work) => {
    const path = `${deps.home}/${deps.name}.lock`;
    const isHeld: FileLock['isHeld'] = async (fields) => isHolding(deps, fields, async () => isRecent(deps, fields['at'], LIMIT_MS));
    const lock = { path, text: JSON.stringify(await ownFields(deps)), tries: deps.tries ?? TRIES, isPatient: true, isHeld };
    const first = await takeLock(deps, lock);
    const taken = !first.ok && first.error.kind === 'gone' ? await takeInNew(deps, lock) : first;
    if (!taken.ok) return refused(deps, path, taken.error);
    const done = await work();
    await freeLock(deps, lock);
    return done;
  };
