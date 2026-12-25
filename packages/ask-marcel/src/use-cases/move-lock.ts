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

// The time of the last change of a file that nobody writes any more. None when it is young, and none when there is no file: a
// file that is gone is not an old one, and another start can make the next one at this moment.
const oldAt = async (deps: LockDeps, path: string): Promise<string | undefined> => {
  const changed = await deps.folders.modifiedAt(path);
  return changed.ok && deps.clock.now().getTime() - Date.parse(changed.value) >= LIMIT_MS ? changed.value : undefined;
};

// A lock with no text is a lock that another start makes at this moment, or one that a kill cut: its age tells.
const isLeft = async (deps: LockDeps, lock: string, text: string): Promise<boolean> => {
  const fields = jsonFieldsOf(text);
  return fields['pid'] === undefined ? (await oldAt(deps, lock)) !== undefined : holderOf(deps, fields, LIMIT_MS) === undefined;
};

const removeWhen = async (deps: LockDeps, lock: string, text: string): Promise<void> => {
  const now = await deps.files.readText(lock);
  if (now.ok && now.value === text) await deps.files.remove(lock);
};

// The right to remove a file: the one start that makes the file beside it has it. A kill can leave a right. Then the start
// that has the right to remove exactly that one goes on in its place, so two starts never have it together. The answer is the
// files to remove at the end, in this order. None: another start has the right now.
const rightAt = async (deps: LockDeps, right: string): Promise<ReadonlyArray<string>> => {
  const claimed = await deps.folders.claim(right, '');
  if (claimed.ok) return [right];
  const left = await oldAt(deps, right);
  if (left === undefined) return [];
  const rights = await rightAt(deps, `${right}.${Date.parse(left)}`);
  if (rights.length === 0 || (await oldAt(deps, right)) === left) return rights.length === 0 ? [] : [right, ...rights];
  await removeAll(deps, rights);
  return [];
};

const removeAll = async (deps: LockDeps, paths: ReadonlyArray<string>): Promise<void> => {
  for (const path of paths) await deps.files.remove(path);
};

// Two starts can find the same old lock. The one with the right removes it, and only while it is the lock that it judged: so
// no start removes the new lock of another one. The time tells an old lock with no text from a new one with no text yet.
const removeLeft = async (deps: LockDeps, lock: string, text: string): Promise<void> => {
  const rights = await rightAt(deps, `${lock}.old`);
  if (rights.length === 0) return deps.folders.wait(WAIT_MS);
  const now = await deps.files.readText(lock);
  if (now.ok && now.value === text && (await isLeft(deps, lock, text))) await deps.files.remove(lock);
  await removeAll(deps, rights);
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
    if (text.ok && (await isLeft(deps, lock, text.value))) await removeLeft(deps, lock, text.value);
    else await deps.folders.wait(WAIT_MS);
  }
  return stopMove('busy', `another start gives ${OLD_HOME} its new name now (${lock}). Start the same command again in ten minutes.`);
};

export const unlockMove = async (deps: LockDeps, own: string): Promise<void> => removeWhen(deps, lockPath(deps.workspace), own);
