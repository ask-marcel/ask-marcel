import { NEW_HOME, OLD_HOME } from '../domain/old-names.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { FolderMove } from './ports/folder-move.ts';
import type { Processes } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';
import { stopMove } from './stop-move.ts';

export type LockDeps = {
  readonly files: Files;
  readonly folders: FolderMove;
  readonly processes: Processes;
  readonly clock: Clock;
  readonly workspace: string;
  readonly pid: number;
};

const TRIES = 20;
const WAIT_MS = 500;
const LIMIT_MS = 600_000;

export const lockPath = (workspace: string): string => `${workspace}/${NEW_HOME}-move.lock`;

// The process that a text names, while it runs and while the text is young: a process id can name another program after a
// restart.
export const holderOf = (deps: Pick<LockDeps, 'processes' | 'clock'>, fields: Readonly<Record<string, unknown>>, limitMs: number): number | undefined => {
  const { pid, at } = fields;
  if (typeof pid !== 'number' || !deps.processes.isRunning(pid)) return undefined;
  return deps.clock.now().getTime() - Date.parse(String(at)) < limitMs ? pid : undefined;
};

// A lock with no text is a lock that another start makes at this moment, or one that a kill cut: its age tells.
const isYoung = async (deps: LockDeps, lock: string): Promise<boolean> => {
  const changed = await deps.folders.modifiedAt(lock);
  return changed.ok && deps.clock.now().getTime() - Date.parse(changed.value) < LIMIT_MS;
};

const isOld = async (deps: LockDeps, lock: string, text: string): Promise<boolean> => {
  const fields = jsonFieldsOf(text);
  return fields['pid'] === undefined ? !(await isYoung(deps, lock)) : holderOf(deps, fields, LIMIT_MS) === undefined;
};

const removeWhen = async (deps: LockDeps, lock: string, text: string): Promise<void> => {
  const now = await deps.files.readText(lock);
  if (now.ok && now.value === text) await deps.files.remove(lock);
};

// Two starts can find the same old lock. The one that makes the file beside it removes the lock, and only while it still has
// the old text: so no start removes the new lock of another one.
const removeOld = async (deps: LockDeps, lock: string, text: string): Promise<void> => {
  const right = `${lock}.old`;
  const claimed = await deps.folders.claim(right, '');
  if (!claimed.ok) {
    if (claimed.error.kind === 'taken' && !(await isYoung(deps, right))) await deps.files.remove(right);
    await deps.folders.wait(WAIT_MS);
    return;
  }
  await removeWhen(deps, lock, text);
  await deps.files.remove(right);
};

// One start at a time. The answer is the text of the lock, for its end.
export const lockMove = async (deps: LockDeps): Promise<Result<string, StepError>> => {
  const lock = lockPath(deps.workspace);
  const own = JSON.stringify({ pid: deps.pid, at: deps.clock.now().toISOString() });
  for (let tries = 1; tries <= TRIES; tries += 1) {
    const claimed = await deps.folders.claim(lock, own);
    if (claimed.ok) return ok(own);
    if (claimed.error.kind !== 'taken') return stopMove(claimed.error.kind, claimed.error.message);
    const text = await deps.files.readText(lock);
    if (text.ok && (await isOld(deps, lock, text.value))) await removeOld(deps, lock, text.value);
    else await deps.folders.wait(WAIT_MS);
  }
  return stopMove('busy', `another start gives ${OLD_HOME} its new name now (${lock}). Start the same command again in ten minutes.`);
};

export const unlockMove = async (deps: LockDeps, own: string): Promise<void> => removeWhen(deps, lockPath(deps.workspace), own);
