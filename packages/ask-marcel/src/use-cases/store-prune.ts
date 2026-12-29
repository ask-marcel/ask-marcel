import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { PruneSetting } from '../domain/store-prune.ts';
import { pruneCommand } from '../domain/store-prune.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { Processes } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';
import { keepChangedNotes } from './changed-notes.ts';
import { writeKeepList } from './prune-keep.ts';
import { pruneSettingPath, readPruneSetting } from './read-prune-setting.ts';
import { isStoreSetUp } from './store-set-up.ts';
import { busyNow } from './store-busy.ts';

// A first prune of a large store can take long.
const PRUNE_LIMIT_MS = 1_800_000;
// 0: done. 3: done, and some files stay for the next run.
const DONE: ReadonlySet<number> = new Set([0, 3]);
const STEP = 'storePrune';

// `dry-run`: what a prune with this number deletes, and nothing kept. `apply`: the first prune, then the setting is kept,
// so that each later collect prunes. `off`: the setting goes, and no prune runs.
export type StorePruneRequest = { readonly mode: 'dry-run' | 'apply' | 'off'; readonly days: number; readonly keepFolders: ReadonlyArray<string> };

export type StorePruneSummary = {
  readonly mode: StorePruneRequest['mode'];
  readonly days: number | null;
  readonly keepFolders: ReadonlyArray<string>;
  // The mail threads that the keep list keeps (each thread with a context file).
  readonly keptThreads: number | null;
  // The lines of ask-marcel-office-sync for each source and the total, as ask-marcel-office-sync writes them.
  readonly summary: ReadonlyArray<string>;
  // The setting after the command: what each later collect uses.
  readonly setting: PruneSetting | null;
};

export type StorePruneDeps = {
  readonly files: Files;
  readonly processes: Processes;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly store: string;
  readonly workspace: string;
  readonly home: string;
  readonly marker: string;
};

export type StorePrune = (request: StorePruneRequest) => Promise<Result<StorePruneSummary, StepError>>;

const failed = (cause: string, message: string): Result<never, StepError> => err({ step: STEP, cause, message });

// The lines of ask-marcel-office-sync for each source and the total: a line of a dry run starts with spaces, and a log line with `{`.
const summaryOf = (output: string): ReadonlyArray<string> => output.split(/\r?\n/).filter((line) => line.trim() !== '' && !/^[\s{]/.test(line));

// A remove of a setting that is not there is no error.
const removeSetting = async (deps: StorePruneDeps): Promise<Result<StorePruneSummary, StepError>> => {
  const removed = await deps.files.remove(pruneSettingPath(deps.home));
  if (!removed.ok) return failed(removed.error.kind, removed.error.message);
  deps.logger.info('store.prune', { mode: 'off', days: null, keptThreads: null });
  return ok({ mode: 'off', days: null, keepFolders: [], keptThreads: null, summary: [], setting: null });
};

// The store must be set up, and no store sync may run: ask-marcel-office-sync would refuse the prune of a locked store.
const refusal = async (deps: StorePruneDeps): Promise<Result<undefined, StepError>> => {
  const held = await busyNow(deps, deps.clock.now());
  if (held !== undefined) return failed('store-busy', `a store sync runs since ${held.since}: try again when it ends`);
  if (!(await isStoreSetUp(deps.files, deps.store))) return failed('not-set-up', 'the store is not set up: run store-setup first');
  return ok(undefined);
};

const runPrune = async (deps: StorePruneDeps, setting: PruneSetting, keepList: string, isDryRun: boolean): ReturnType<Processes['run']> => {
  const run = await deps.processes.run(pruneCommand(setting, keepList, deps.store, isDryRun), { cwd: deps.workspace, timeoutMs: PRUNE_LIMIT_MS });
  // Also after a prune that failed: it can have moved some files before.
  if (!isDryRun) await keepChangedNotes(deps, deps.clock.now());
  return run;
};

const prune = async (deps: StorePruneDeps, request: StorePruneRequest): Promise<Result<StorePruneSummary, StepError>> => {
  const refused = await refusal(deps);
  if (!refused.ok) return refused;
  const keepList = await writeKeepList({ files: deps.files, home: deps.home, store: deps.store });
  if (!keepList.ok) return keepList;
  const setting: PruneSetting = { days: request.days, keepFolders: request.keepFolders };
  const run = await runPrune(deps, setting, keepList.value.path, request.mode === 'dry-run');
  if (!run.ok) return failed(run.error.kind, run.error.message);
  if (!DONE.has(run.value.exitCode)) return failed('sync-failed', `exit code ${run.value.exitCode}: ${run.value.output.trim().split('\n').at(-1)}`);
  if (request.mode === 'apply') {
    const kept = await deps.files.writeText(pruneSettingPath(deps.home), `${JSON.stringify(setting, undefined, 2)}\n`);
    if (!kept.ok) return failed(kept.error.kind, kept.error.message);
  }
  const now = request.mode === 'apply' ? ok(setting) : await readPruneSetting(deps.files, deps.home);
  if (!now.ok) return now;
  deps.logger.info('store.prune', { mode: request.mode, days: request.days, keptThreads: keepList.value.threads });
  return ok({
    mode: request.mode,
    days: request.days,
    keepFolders: request.keepFolders,
    keptThreads: keepList.value.threads,
    summary: summaryOf(run.value.output),
    setting: now.value ?? null,
  });
};

export const createStorePrune =
  (deps: StorePruneDeps): StorePrune =>
  async (request) =>
    request.mode === 'off' ? removeSetting(deps) : prune(deps, request);
