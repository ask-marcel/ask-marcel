import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { FolderMove, FolderMoveError } from './ports/folder-move.ts';

// A lock file, made only when it is not there: of the starts that ask for it, one has it at a time. The move of the workspace
// folder and the writes of a batch each have one.

export type FileLockDeps = {
  readonly files: Pick<Files, 'readText' | 'remove'>;
  readonly folders: Pick<FolderMove, 'claim' | 'modifiedAt' | 'wait'>;
  readonly clock: Clock;
};

export type FileLock = {
  readonly path: string;
  // A JSON object with the `pid` of this start. No other start has the same text.
  readonly text: string;
  // How often this start asks, with half a second between two times.
  readonly tries: number;
  // Does this start wait for the end of another one that works? If not, it is refused at once.
  readonly isPatient: boolean;
  // Does the start of these fields still work?
  readonly isHeld: (fields: Readonly<Record<string, unknown>>) => Promise<boolean>;
};

// `busy`: another start has the lock. `text` is what the lock says about it, or '' when nothing could be read.
export type LockRefusal = FolderMoveError | { readonly kind: 'busy'; readonly text: string };

const WAIT_MS = 500;
// A start makes a lock, or removes an old one, in some milliseconds.
const LIMIT_MS = 600_000;

// The time of the last change of a file that nobody writes any more. None when it is young, and none when there is no file: a
// file that is gone is not an old one, and another start can make the next one at this moment.
const oldAt = async (deps: FileLockDeps, path: string): Promise<string | undefined> => {
  const changed = await deps.folders.modifiedAt(path);
  return changed.ok && deps.clock.now().getTime() - Date.parse(changed.value) >= LIMIT_MS ? changed.value : undefined;
};

// A lock with no text is a lock that another start makes at this moment, or one that a kill cut: its age tells.
const isLeft = async (deps: FileLockDeps, lock: FileLock, text: string): Promise<boolean> => {
  const fields = jsonFieldsOf(text);
  return fields['pid'] === undefined ? (await oldAt(deps, lock.path)) !== undefined : !(await lock.isHeld(fields));
};

// The right to remove a file: the one start that makes the file beside it has it. A kill can leave a right. Then the start
// that has the right to remove exactly that one goes on in its place, so two starts never have it together. The answer is the
// files to remove at the end, in this order. None: another start has the right now.
const rightAt = async (deps: FileLockDeps, right: string): Promise<ReadonlyArray<string>> => {
  const claimed = await deps.folders.claim(right, '');
  if (claimed.ok) return [right];
  const left = await oldAt(deps, right);
  if (left === undefined) return [];
  const rights = await rightAt(deps, `${right}.${Date.parse(left)}`);
  if (rights.length === 0 || (await oldAt(deps, right)) === left) return rights.length === 0 ? [] : [right, ...rights];
  await removeAll(deps, rights);
  return [];
};

const removeAll = async (deps: FileLockDeps, paths: ReadonlyArray<string>): Promise<void> => {
  for (const path of paths) await deps.files.remove(path);
};

// Two starts can find the same old lock. The one with the right removes it, and only while it is the lock that it judged: so
// no start removes the new lock of another one. The time tells an old lock with no text from a new one with no text yet.
const removeLeft = async (deps: FileLockDeps, lock: FileLock, text: string): Promise<void> => {
  const rights = await rightAt(deps, `${lock.path}.old`);
  if (rights.length === 0) return deps.folders.wait(WAIT_MS);
  const now = await deps.files.readText(lock.path);
  if (now.ok && now.value === text && (await isLeft(deps, lock, text))) await deps.files.remove(lock.path);
  await removeAll(deps, rights);
};

// `gone`: the folder of the lock is not there.
export const takeLock = async (deps: FileLockDeps, lock: FileLock): Promise<Result<true, LockRefusal>> => {
  let last = '';
  for (let tries = 1; tries <= lock.tries; tries += 1) {
    const claimed = await deps.folders.claim(lock.path, lock.text);
    if (claimed.ok) return ok(true);
    if (claimed.error.kind !== 'taken') return err(claimed.error);
    const text = await deps.files.readText(lock.path);
    last = text.ok ? text.value : '';
    if (text.ok && (await isLeft(deps, lock, text.value))) await removeLeft(deps, lock, text.value);
    else if (lock.isPatient || jsonFieldsOf(last)['pid'] === undefined) {
      await deps.folders.wait(WAIT_MS);
    } else {
      break;
    }
  }
  return err({ kind: 'busy', text: last });
};

// Only the own lock goes: another start can have taken it over.
export const freeLock = async (deps: FileLockDeps, lock: Pick<FileLock, 'path' | 'text'>): Promise<void> => {
  const now = await deps.files.readText(lock.path);
  if (now.ok && now.value === lock.text) await deps.files.remove(lock.path);
};
