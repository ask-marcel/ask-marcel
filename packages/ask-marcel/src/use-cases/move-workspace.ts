import { NEW_HOME, OLD_HOME, OLD_HOME_NOTICE, goBackText, STORE_LOCKS } from '../domain/old-names.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import { BUSY_MS } from './apply-checks.ts';
import { keepMoveNews } from './move-news.ts';
import type { LockDeps } from './move-lock.ts';
import { holderOf, lockMove, unlockMove } from './move-lock.ts';
import type { FolderMove } from './ports/folder-move.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';
import { renameInTexts } from './rename-in-texts.ts';
import { stopMove } from './stop-move.ts';
import { readStoreSync } from './store-sync.ts';

// `fullPath`: the workspace as a text names it, from the root of the disk.
export type MoveDeps = LockDeps & { readonly logger: Logger; readonly fullPath: string };

// `leftBehind`: the old folder when it is there beside the new one, else null.
export type MovedWorkspace = { readonly leftBehind: string | null };
export type MoveWorkspace = () => Promise<Result<MovedWorkspace, StepError>>;

type Places = { readonly old: string; readonly home: string };

// In the folder from just before its rename until its last text is written: a start that finds it does the rest.
const PENDING = 'move-pending.json';
const RENAME_TRIES = 5;
const WAIT_MS = 500;

const updateIn = async (deps: MoveDeps, old: string): Promise<string | undefined> => {
  for (const name of STORE_LOCKS) {
    const text = await deps.files.readText(`${old}/store/${name}`);
    const { pid } = jsonFieldsOf(text.ok ? text.value : '');
    if (typeof pid === 'number' && deps.processes.isRunning(pid)) return `an update of the store (process ${pid})`;
  }
  return undefined;
};

const writesIn = async (deps: MoveDeps, old: string): Promise<string | undefined> => {
  const names = await deps.files.listFileNames(`${old}/writes`);
  const batches = names.ok ? names.value : [];
  for (const name of batches) {
    const text = await deps.files.readText(`${old}/writes/${name}`);
    const { apply } = jsonFieldsOf(text.ok ? text.value : '');
    const pid = holderOf(deps, new Object(apply) as Readonly<Record<string, unknown>>, BUSY_MS);
    if (pid !== undefined) return `a write batch (process ${pid})`;
  }
  return undefined;
};

// Work that writes in the old folder now.
const workIn = async (deps: MoveDeps, old: string): Promise<string | undefined> => {
  const sync = await readStoreSync({ ...deps, marker: `${old}/store-sync.json` }, deps.clock.now());
  if (sync?.status === 'running') return `a store sync since ${sync.sync.startedAt} (process ${sync.sync.pid})`;
  return (await updateIn(deps, old)) ?? (await writesIn(deps, old));
};

// Windows refuses the rename while a file of the folder is open. A virus scanner lets go after a moment.
const renameWithTries = async (deps: MoveDeps, { old, home }: Places): ReturnType<FolderMove['rename']> => {
  for (let tries = 1; tries < RENAME_TRIES; tries += 1) {
    const renamed = await deps.folders.rename(old, home);
    if (renamed.ok || renamed.error.kind !== 'in-use') return renamed;
    await deps.folders.wait(WAIT_MS);
  }
  return deps.folders.rename(old, home);
};

const renameHome = async (deps: MoveDeps, places: Places): Promise<Result<true, StepError>> => {
  const work = await workIn(deps, places.old);
  if (work !== undefined)
    return stopMove('busy', `${places.old} gets the name ${NEW_HOME}, but ${work} writes in it now. Wait for its end, then start the same command again. Nothing moved.`);
  // A claim makes no folder: a mark must never bring the old folder back.
  const marked = await deps.folders.claim(`${places.old}/${PENDING}`, `${JSON.stringify({ from: OLD_HOME, at: deps.clock.now().toISOString() })}\n`);
  if (!marked.ok && marked.error.kind !== 'taken') return stopMove(marked.error.kind, `${marked.error.message}. Nothing moved.`);
  const renamed = await renameWithTries(deps, places);
  if (renamed.ok) return ok(true);
  const open =
    renamed.error.kind === 'in-use' ? ' A program has a file of this folder open: close editors, terminals and file windows that show it, then start the same command again.' : '';
  return stopMove(renamed.error.kind, `cannot rename ${places.old} to ${places.home}: ${renamed.error.message}.${open} Nothing moved.`);
};

// The time of the move, as the mark in the folder has it: each move has a folder of its own for the texts of before.
const stampOf = async (deps: MoveDeps, home: string): Promise<string> => {
  const text = await deps.files.readText(`${home}/${PENDING}`);
  const { at } = jsonFieldsOf(text.ok ? text.value : '');
  const time = typeof at === 'string' && !Number.isNaN(Date.parse(at)) ? at : deps.clock.now().toISOString();
  return time.slice(0, 19).replaceAll(':', '-');
};

const finish = async (deps: MoveDeps, { old, home }: Places): Promise<Result<true, StepError>> => {
  // First, so that an old version that runs now has no time to make the folder again. When it did, this makes nothing, and
  // the end of the move names the folder.
  await deps.folders.claim(old, OLD_HOME_NOTICE);
  const backup = `archive/rename-${await stampOf(deps, home)}`;
  const report = await renameInTexts(deps, { home, backup: `${home}/${backup}` });
  if (!report.ok) return report;
  const page = `${backup}/GO-BACK.md`;
  const written = await deps.files.writeText(`${home}/${page}`, goBackText(report.value));
  if (!written.ok) return stopMove(written.error.kind, written.error.message);
  const kept = await keepMoveNews(deps.files, home, { page, look: report.value.look });
  if (!kept.ok) return stopMove(kept.error.kind, kept.error.message);
  const ended = await deps.files.remove(`${home}/${PENDING}`);
  if (!ended.ok) return stopMove(ended.error.kind, ended.error.message);
  deps.logger.info('workspace.moved', { changed: report.value.changed.length, look: report.value.look.length });
  return ok(true);
};

// `old`: a folder with the old name. A file there is the notice of an earlier move.
type State = { readonly old: boolean; readonly home: boolean; readonly pending: boolean };

const stateOf = async (deps: MoveDeps, { old, home }: Places): Promise<Result<State, StepError>> => {
  const [first, second, third] = [await deps.folders.kindOf(old), await deps.folders.kindOf(home), await deps.folders.kindOf(`${home}/${PENDING}`)];
  if (!first.ok) return stopMove(first.error.kind, first.error.message);
  if (!second.ok) return stopMove(second.error.kind, second.error.message);
  if (!third.ok) return stopMove(third.error.kind, third.error.message);
  return ok({ old: first.value === 'folder', home: second.value !== 'none', pending: third.value !== 'none' });
};

const isDone = (state: State): boolean => !state.pending && (state.home || !state.old);

const moveNow = async (deps: MoveDeps, places: Places): Promise<Result<true, StepError>> => {
  // The start that had the lock before can have done all of it.
  const state = await stateOf(deps, places);
  if (!state.ok) return state;
  if (isDone(state.value)) return ok(true);
  const renamed = state.value.home ? ok(true as const) : await renameHome(deps, places);
  return renamed.ok ? finish(deps, places) : renamed;
};

const moveWithLock = async (deps: MoveDeps, places: Places): Promise<Result<true, StepError>> => {
  const locked = await lockMove(deps);
  if (!locked.ok) return locked;
  const moved = await moveNow(deps, places);
  await unlockMove(deps, locked.value);
  return moved;
};

// A kill can leave the notice with no text. It stops an old program all the same, but a person reads nothing in it.
const fillNotice = async (deps: MoveDeps, { old }: Places, state: State): Promise<void> => {
  const text = state.old || !state.home ? undefined : await deps.files.readText(old);
  if (text?.ok === true && text.value === '') await deps.files.writeText(old, OLD_HOME_NOTICE);
};

// Before a command reads the workspace: the folder of the old name gets the new one, one time. Nothing is copied together
// and nothing is deleted. With both folders there, neither changes.
export const createMoveWorkspace =
  (deps: MoveDeps): MoveWorkspace =>
  async () => {
    const places = { old: `${deps.workspace}/${OLD_HOME}`, home: `${deps.workspace}/${NEW_HOME}` };
    const before = await stateOf(deps, places);
    if (!before.ok) return before;
    const moved = isDone(before.value) ? ok(true as const) : await moveWithLock(deps, places);
    if (!moved.ok) return moved;
    const after = await stateOf(deps, places);
    if (!after.ok) return after;
    await fillNotice(deps, places, after.value);
    return ok({ leftBehind: after.value.old ? places.old : null });
  };
