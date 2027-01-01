import { isOlderThan } from '../domain/calendar-day.ts';
import { isExpiredMonth, isExpiredRun } from '../domain/expiry.ts';
import type { Plugin } from '../domain/plugin.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Files, FolderEntry } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';
import { itemsPath, readItemBook } from './items.ts';
import { lastListsAt } from './lost-items.ts';
import { liveRuns } from './open-runs.ts';
import { readRunState } from './read-run-state.ts';

const RUN_DAYS = 2;
const CACHE_DAYS = 14;
// A context file of a mail thread stays 90 days after its last change (the file time).
const CONTEXT_DAYS = 90;
// A write batch stays as long as the write tool keeps the undo of its runs.
const BATCH_DAYS = 30;

export type SweepDeps = { readonly files: Files; readonly home: string };
export type SweepOptions = { readonly deleteArchives: boolean };

type Expired = (entry: FolderEntry) => boolean;
type Sweep = { readonly folder: string; readonly expired: Expired };

const fail = (error: { readonly kind: string; readonly message: string }): Result<never, StepError> => err({ step: 'tidyFiles', cause: error.kind, message: error.message });

// A folder that is not there has nothing to delete.
const expiredIn = async (files: Files, home: string, sweep: Sweep): Promise<Result<ReadonlyArray<string>, StepError>> => {
  const entries = await files.listEntries(`${home}/${sweep.folder}`);
  if (!entries.ok) return entries.error.kind === 'not-found' ? ok([]) : fail(entries.error);
  return ok(entries.value.filter((entry) => sweep.expired(entry)).map((entry) => `${sweep.folder}/${entry.name}`));
};

const removeAll = async (files: Files, home: string, paths: ReadonlyArray<string>): Promise<Result<ReadonlyArray<string>, StepError>> => {
  for (const path of paths) {
    const removed = await files.remove(`${home}/${path}`);
    if (!removed.ok) return fail(removed.error);
  }
  return ok(paths);
};

// While `items.json` is missing or cannot be read, the last lists of the runs can be all that is left of the open work.
const lastListRuns = async ({ files, home }: SweepDeps): Promise<ReadonlySet<string>> => {
  const [text, book] = [await files.readText(itemsPath(home)), await readItemBook(files, home)];
  if (text.ok && book.ok) return new Set();
  const lists = await lastListsAt(files, home);
  return new Set(lists.map(({ run }) => run));
};

const sweepsOf = async (deps: SweepDeps, plugins: ReadonlyArray<Plugin>, now: Date): Promise<Result<ReadonlyArray<Sweep>, StepError>> => {
  const state = await readRunState(deps.files, deps.home);
  if (!state.ok) return state;
  const snapshot = state.value?.snapshot;
  const live = new Set([...(await liveRuns(deps.files, deps.home, state.value)), ...(await lastListRuns(deps))]);
  return ok([
    { folder: 'runs', expired: (entry) => entry.isFolder && !live.has(entry.name) && isExpiredRun(entry.name, now, RUN_DAYS) },
    { folder: 'research-cache', expired: (entry) => isOlderThan(entry.modifiedAt, now, CACHE_DAYS) },
    { folder: 'context', expired: (entry) => !entry.isFolder && entry.name.endsWith('.md') && isOlderThan(entry.modifiedAt, now, CONTEXT_DAYS) },
    { folder: 'writes', expired: (entry) => !entry.isFolder && entry.name.endsWith('.json') && isOlderThan(entry.modifiedAt, now, BATCH_DAYS) },
    { folder: 'state', expired: (entry) => snapshot !== undefined && entry.name.startsWith('messages-') && `state/${entry.name}` !== snapshot },
    ...plugins.flatMap(({ name, keepDays }) =>
      keepDays === undefined ? [] : { folder: `data/${name}`, expired: (entry: FolderEntry) => isOlderThan(entry.modifiedAt, now, keepDays) }
    ),
  ]);
};

const expiredFiles = async (deps: SweepDeps, sweeps: ReadonlyArray<Sweep>): Promise<Result<ReadonlyArray<string>, StepError>> => {
  const found: string[] = [];
  for (const sweep of sweeps) {
    const paths = await expiredIn(deps.files, deps.home, sweep);
    if (!paths.ok) return paths;
    found.push(...paths.value);
  }
  return ok(found);
};

type Swept = { readonly deleted: ReadonlyArray<string>; readonly expiredArchives: ReadonlyArray<string> };

const ARCHIVE = 'memory/archive';

// The expired files first, then the expired archive months: listed always, deleted only with the owner's yes.
export const sweep = async (
  deps: SweepDeps,
  plugins: ReadonlyArray<Plugin>,
  options: SweepOptions,
  closed: ReadonlyArray<string>,
  now: Date
): Promise<Result<Swept, StepError>> => {
  const sweeps = await sweepsOf(deps, plugins, now);
  if (!sweeps.ok) return sweeps;
  const files = await expiredFiles(deps, [...sweeps.value, { folder: ARCHIVE, expired: (entry) => entry.isFolder && isExpiredMonth(entry.name, now) }]);
  if (!files.ok) return files;
  const archives = files.value.filter((path) => path.startsWith(`${ARCHIVE}/`));
  const expired = options.deleteArchives ? files.value : files.value.filter((path) => !archives.includes(path));
  const deleted = await removeAll(deps.files, deps.home, [...expired, ...closed]);
  return deleted.ok ? ok({ deleted: deleted.value, expiredArchives: archives.map((path) => path.slice(ARCHIVE.length + 1)) }) : deleted;
};
