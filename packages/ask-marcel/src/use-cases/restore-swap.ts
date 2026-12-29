import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Alone } from './alone.ts';
import type { Files } from './ports/files.ts';
import type { FolderMove } from './ports/folder-move.ts';
import type { Logger } from './ports/logger.ts';
import type { PlainFiles } from './ports/plain-files.ts';
import type { StepError } from './ports/step-error.ts';

// The change of the files of a restore: all of them, or none. The new files lie ready in `<base>/new`, and each old one moves
// to `<base>/old`, where it stays. A mark names the work from before the first move until after the last one. A program that is
// killed in between leaves the mark, and the next command puts the old files back before it reads anything.

export type SwapDeps = { readonly plain: PlainFiles; readonly files: Files; readonly folders: FolderMove; readonly logger: Logger; readonly home: string };

// `path`: a file or a folder, from the `.marcel` folder. `was`: it is there now. `comes`: a new one lies ready.
export type Swap = { readonly path: string; readonly was: boolean; readonly comes: boolean };
// `base`: the folder of this restore, from the `.marcel` folder.
export type SwapPlan = { readonly base: string; readonly swaps: ReadonlyArray<Swap> };

type Moved = Result<true, StepError>;

export const RESTORE = 'backup restore';
const [TRIES, WAIT_MS] = [5, 500];
const markOf = (home: string): string => `${home}/restore-pending.json`;

export const stopRestore = (cause: string, message: string): Result<never, StepError> => err({ step: RESTORE, cause, message });

// Windows refuses a rename while a file is open. A virus scanner lets go after a moment.
const move = async ({ plain, folders }: SwapDeps, from: string, to: string): Promise<Moved> => {
  const folder = await plain.makeFolder(to.slice(0, to.lastIndexOf('/')));
  if (!folder.ok) return stopRestore(folder.error.kind, folder.error.message);
  let moved = await folders.rename(from, to);
  for (let tries = 1; tries < TRIES && !moved.ok && moved.error.kind === 'in-use'; tries += 1) {
    await folders.wait(WAIT_MS);
    moved = await folders.rename(from, to);
  }
  return moved.ok ? moved : stopRestore(moved.error.kind, `cannot move ${from}: ${moved.error.message}`);
};

const isThere = async ({ folders }: SwapDeps, path: string): Promise<Result<boolean, StepError>> => {
  const kind = await folders.kindOf(path);
  return kind.ok ? ok(kind.value !== 'none') : stopRestore(kind.error.kind, `cannot look at ${path}: ${kind.error.message}`);
};

type Paths = { readonly now: string; readonly old: string; readonly next: string };
const pathsOf = ({ home }: SwapDeps, base: string, { path }: Swap): Paths => ({ now: `${home}/${path}`, old: `${home}/${base}/old/${path}`, next: `${home}/${base}/new/${path}` });

const swapOne = async (deps: SwapDeps, base: string, swap: Swap): Promise<Moved> => {
  const { now, old, next } = pathsOf(deps, base, swap);
  const away = swap.was ? await move(deps, now, old) : ok(true as const);
  return away.ok && swap.comes ? move(deps, next, now) : away;
};

// Where a stop left this one: what lies in `old` and in `new` tells it, also after a stop in the way back.
const undoOne = async (deps: SwapDeps, base: string, swap: Swap): Promise<Moved> => {
  const { now, old, next } = pathsOf(deps, base, swap);
  const [isNow, isOld, isNext] = [await isThere(deps, now), await isThere(deps, old), await isThere(deps, next)];
  if (!isNow.ok) return isNow;
  if (!isOld.ok) return isOld;
  if (!isNext.ok) return isNext;
  const isChanged = swap.was ? isOld.value : swap.comes && !isNext.value;
  if (!isChanged) return ok(true);
  const away = isNow.value ? await move(deps, now, next) : ok(true as const);
  return away.ok && swap.was ? move(deps, old, now) : away;
};

const undoAll = async (deps: SwapDeps, { base, swaps }: SwapPlan): Promise<Moved> => {
  for (const swap of swaps.toReversed()) {
    const undone = await undoOne(deps, base, swap);
    if (!undone.ok) return undone;
  }
  const ended = await deps.files.remove(markOf(deps.home));
  if (!ended.ok) return stopRestore(ended.error.kind, ended.error.message);
  // Each old file is at its place again: only copies of the zip are left here.
  await deps.files.remove(`${deps.home}/${base}`);
  return ok(true);
};

const swapAll = async (deps: SwapDeps, { base, swaps }: SwapPlan): Promise<Moved> => {
  for (const swap of swaps) {
    const swapped = await swapOne(deps, base, swap);
    if (!swapped.ok) return swapped;
  }
  // From here on the new files count.
  const ended = await deps.files.remove(markOf(deps.home));
  return ended.ok ? ok(true) : stopRestore(ended.error.kind, ended.error.message);
};

export const swapFiles = async (deps: SwapDeps, plan: SwapPlan): Promise<Moved> => {
  const marked = await deps.files.writeText(markOf(deps.home), `${JSON.stringify(plan)}\n`);
  if (!marked.ok) return stopRestore(marked.error.kind, `${marked.error.message}. Nothing is changed`);
  const swapped = await swapAll(deps, plan);
  if (swapped.ok) {
    const hasOld = plan.swaps.some(({ was }) => was);
    await deps.files.remove(`${deps.home}/${plan.base}${hasOld ? '/new' : ''}`);
    return swapped;
  }
  const undone = await undoAll(deps, plan);
  const { cause, message } = swapped.error;
  if (undone.ok) return stopRestore(cause, `${message}. Nothing is changed: the old files are at their place again`);
  return stopRestore(
    cause,
    `${message}. Then the way back stopped too: ${undone.error.message}. The old files are in ${deps.home}/${plan.base}/old. The next command of Ask Marcel tries the way back again`
  );
};

// A path inside the `.marcel` folder: a name, or one in a folder of plugins.
const SWAPPED = /^(?:plugins(?:-off)?\/)?[^/\\.][^/\\]*$/;
const isSwap = (value: unknown): value is Swap => {
  const { path, was, comes } = new Object(value) as Readonly<Record<string, unknown>>;
  return typeof path === 'string' && SWAPPED.test(path) && typeof was === 'boolean' && typeof comes === 'boolean';
};

// Only a folder of a restore: the way back removes it at its end.
const BASE = /^archive\/restore-[\w-]+$/;

const planIn = (text: string): SwapPlan | undefined => {
  const { base, swaps } = jsonFieldsOf(text);
  return typeof base === 'string' && BASE.test(base) && Array.isArray(swaps) && swaps.every((one) => isSwap(one)) ? { base, swaps } : undefined;
};

export type SettleDeps = SwapDeps & {
  // The lock of a restore: while another start works on one, nothing goes back.
  readonly alone: Alone;
};

// Before a command reads the work folder: a restore that was stopped in the middle goes back.
export const settleRestore = async (deps: SettleDeps): Promise<Moved> => {
  const mark = markOf(deps.home);
  const left = await isThere(deps, mark);
  if (!left.ok || !left.value) return left.ok ? ok(true) : left;
  return deps.alone(async () => {
    const text = await deps.files.readText(mark);
    // The other start came to its end in the meantime.
    if (!text.ok && text.error.kind === 'not-found') return ok(true);
    const plan = planIn(text.ok ? text.value : '');
    if (plan === undefined) return stopRestore('invalid-state', `cannot read ${mark}, the mark of a restore that was stopped. The old files are in ${deps.home}/archive`);
    const undone = await undoAll(deps, plan);
    if (undone.ok) deps.logger.warn('restore.undone', { files: plan.swaps.length });
    return undone;
  });
};
