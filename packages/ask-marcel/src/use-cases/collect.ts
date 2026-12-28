import { LAST_TRY } from '../domain/plain-reason.ts';
import type { OffPlugin } from '../domain/off-plugins.ts';
import { keepRunsFlags } from '../domain/problem-file.ts';
import type { Plugin, ScriptPlugin } from '../domain/plugin.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import { splitRun } from '../domain/run-command.ts';
import type { Clock } from './ports/clock.ts';
import { startUntold } from './find-no-access.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { Processes, ProcessRun } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';
import type { PruneSetting } from '../domain/store-prune.ts';
import { pruneCommand } from '../domain/store-prune.ts';
import { writeKeepList } from './prune-keep.ts';
import { readPruneSetting } from './read-prune-setting.ts';
import { keepChangedNotes } from './changed-notes.ts';
import { roundsToAsk, settleAsked } from './first-copy.ts';
import { lookForLate } from './late-sources.ts';
import { isStoreSetUp } from './store-set-up.ts';
import { NO_ZONE, storeZone } from './store-zone.ts';
import { askedEndOf, HELD_EXIT, HELD_REASON, readBusySync } from './store-busy.ts';
import { keepGiven, todoListsFlags } from './all-todo-lists.ts';
import type { StoreSync } from '../domain/store-sync.ts';

const MS_IN_SECOND = 1000;
const SYNC_LIMIT_MS = 1_800_000;
const PLUGIN_LIMIT_MS = 900_000;
const MS_IN_MINUTE = 60_000;
// ask-marcel-office-sync ends with 3 when the update finished and some items failed: it tries them again in the next run.
const SYNC_DONE: ReadonlySet<number> = new Set([0, 3]);
const PLUGIN_DONE: ReadonlySet<number> = new Set([0]);

// `busy`: a store sync runs, so ask-marcel-office-sync was not started.
export type SourceRun =
  | { readonly source: string; readonly status: 'done'; readonly seconds: number }
  | { readonly source: string; readonly status: 'failed' | 'busy'; readonly seconds: number; readonly reason: string };

export type CollectSummary = {
  // True when the Microsoft 365 store was updated. The cursor of a run moves only then.
  readonly ok: boolean;
  readonly startedAt: string;
  // The end of the collect, after the last source. done moves the cursor to it, so that a file that this collect
  // wrote is news in this run only.
  readonly endedAt: string;
  // True when a store sync runs: the store was not updated, and the plan uses the store as it is.
  readonly storeBusy: boolean;
  readonly sources: ReadonlyArray<SourceRun>;
  // The plugins that no script collects: the agent of the skill obeys their rules.
  readonly agentPlugins: ReadonlyArray<string>;
  // Only when a plugin waits for the owner's yes: this collect did not start it. It does not change `ok`.
  readonly waitingPlugins?: ReadonlyArray<OffPlugin>;
  // Only when the store did not get the zone of the profile, or gets another zone than it had: the line for the agent.
  readonly zoneKept?: string;
  readonly zoneChanged?: string;
};

export type CollectDeps = {
  readonly files: Files;
  readonly processes: Processes;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly store: string;
  readonly workspace: string;
  // The record of the last store sync, `.marcel/store-sync.json`.
  readonly marker: string;
  // The `.marcel` folder: the size limit of the store (`store-prune.json`), the keep list and the context files.
  readonly home: string;
  // The plugins that wait for the owner's yes.
  readonly waiting?: ReadonlyArray<OffPlugin>;
};

export type Collect = (plugins: ReadonlyArray<Plugin>) => Promise<Result<CollectSummary, StepError>>;

// `ask-marcel-office-sync update` syncs only the sources already in the store: on a store with no source it does nothing and ends with 0.
const NOT_SET_UP: SourceRun = { source: 'ask-marcel-office-sync', status: 'failed', seconds: 0, reason: 'the store is not set up: run store-setup first' };

type Source = { readonly source: string; readonly command: ReadonlyArray<string>; readonly timeoutMs: number; readonly done: ReadonlySet<number>; readonly heldExit?: number };

const storeOf = (deps: CollectDeps, added: ReadonlyArray<string>): Source => ({
  source: 'ask-marcel-office-sync',
  command: ['ask-marcel-office-sync', 'update', '--out', deps.store, ...keepRunsFlags, ...added],
  timeoutMs: SYNC_LIMIT_MS,
  done: SYNC_DONE,
  heldExit: HELD_EXIT,
});

// A run line that cannot be split (a quote that is not closed) gives no source to start, only its failure.
const scriptOf = (plugin: ScriptPlugin): Source | SourceRun => {
  const command = splitRun(plugin.run);
  if (!command.ok) return { source: plugin.name, status: 'failed', seconds: 0, reason: command.error.message };
  const timeoutMs = plugin.timeoutMinutes === undefined ? PLUGIN_LIMIT_MS : plugin.timeoutMinutes * MS_IN_MINUTE;
  return { source: plugin.name, command: command.value, timeoutMs, done: PLUGIN_DONE };
};

const scriptsOf = (plugins: ReadonlyArray<Plugin>): ReadonlyArray<Source | SourceRun> => plugins.flatMap((plugin) => (plugin.kind === 'script' ? scriptOf(plugin) : []));

type Failure = { readonly status: 'failed' | 'busy'; readonly reason: string };

// Why a source failed, in the words of the program: its last line says more than its exit code.
const endOf = ({ exitCode, output }: ProcessRun): string => `exit code ${exitCode}: ${output.trim().split('\n').at(-1)}`;
const failureOf = async (deps: CollectDeps, source: Source): Promise<Failure | undefined> => {
  const run = await deps.processes.run(source.command, { cwd: deps.workspace, timeoutMs: source.timeoutMs });
  if (!run.ok) return { status: 'failed', reason: run.error.message };
  if (source.done.has(run.value.exitCode)) return undefined;
  if (run.value.exitCode === source.heldExit) return { status: 'busy', reason: HELD_REASON };
  return { status: 'failed', reason: endOf(run.value) };
};

const runSource = async (deps: CollectDeps, source: Source): Promise<SourceRun> => {
  const started = deps.clock.now().getTime();
  const failure = await failureOf(deps, source);
  const seconds = Math.round((deps.clock.now().getTime() - started) / MS_IN_SECOND);
  return failure === undefined ? { source: source.source, status: 'done', seconds } : { source: source.source, seconds, ...failure };
};

// One source after the other: the sources share the network and some of them refuse parallel connections.
const runAll = async (deps: CollectDeps, sources: ReadonlyArray<Source | SourceRun>): Promise<ReadonlyArray<SourceRun>> => {
  const runs: SourceRun[] = [];
  for (const source of sources) runs.push('status' in source ? source : await runSource(deps, source));
  return runs;
};

const busy = (since: string): SourceRun => ({
  source: 'ask-marcel-office-sync',
  status: 'busy',
  seconds: 0,
  reason: `a store sync runs since ${since}: the plan uses the store as it is`,
});

// The sources that a sync did not take, or that an older sync tool forgot: one sync that names them, and the tool of now
// keeps them in its list. Its failure does not change the result of the update: `check` and the plan name what is missing.
// A source that it does not find has a row of its own, one time.
const askAgain = async (deps: CollectDeps, sync: StoreSync | undefined, zone: ReadonlyArray<string>): Promise<ReadonlyArray<SourceRun>> => {
  const rows = await Array.fromAsync(await roundsToAsk(deps, sync), async (flags) => {
    const command = ['ask-marcel-office-sync', '--out', deps.store, ...keepRunsFlags, ...zone, '--yes', ...flags];
    const started = deps.clock.now().getTime();
    const run = await deps.processes.run(command, { cwd: deps.workspace, timeoutMs: SYNC_LIMIT_MS });
    await keepChangedNotes(deps, new Date(started));
    const lost = await settleAsked(deps, { runs: [{ flags, end: askedEndOf(run, SYNC_DONE) }], startedAt: sync?.startedAt ?? '', isLast: true });
    const seconds = Math.round((deps.clock.now().getTime() - started) / MS_IN_SECOND);
    return lost.map(({ name }): SourceRun => ({ source: `${LAST_TRY}${name}`, status: 'failed', seconds, reason: run.ok ? endOf(run.value) : run.error.message }));
  });
  return rows.flat();
};

// The update, and then a row for each source of the first copy that the sync tool did not find.
type Runs = readonly [SourceRun, ...ReadonlyArray<SourceRun>];
const storeRun = async (deps: CollectDeps, sync: StoreSync | undefined, zone: ReadonlyArray<string>, startedAt: string): Promise<Runs> => {
  if (!(await isStoreSetUp(deps.files, deps.store))) return [NOT_SET_UP];
  // What is missing now can come with this update, and then `changes` must know that it was missing.
  await lookForLate(deps, { state: undefined, at: startedAt });
  const choice = await todoListsFlags(deps, sync);
  // A set-up can have run since the last collect.
  await keepChangedNotes(deps, new Date(startedAt));
  const run = await runSource(deps, storeOf(deps, [...choice, ...zone]));
  await keepChangedNotes(deps, new Date(startedAt));
  if (run.status !== 'done') return [run];
  if (choice.length > 0) await keepGiven(deps);
  return [run, ...(await askAgain(deps, sync, zone))];
};

const PRUNE = 'prune';

const pruneOf = (deps: CollectDeps, setting: PruneSetting, keepList: string): Source => ({
  source: PRUNE,
  command: pruneCommand(setting, keepList, deps.store, false),
  timeoutMs: PLUGIN_LIMIT_MS,
  done: SYNC_DONE,
  heldExit: HELD_EXIT,
});

const notPruned = (reason: string): SourceRun => ({ source: PRUNE, status: 'failed', seconds: 0, reason });

// The size limit of the store: after a sync that is done, one `ask-marcel-office-sync prune` with the keep folders and a new keep list.
// ask-marcel-office-sync keeps no number, so no other sync (a store sync in the background, an ask-marcel-office-sync by hand) prunes with no keep list.
// With no setting, no prune. A prune that cannot get its setting or its keep list does not run.
const pruneRun = async (deps: CollectDeps, store: SourceRun): Promise<ReadonlyArray<SourceRun>> => {
  if (store.status !== 'done') return [];
  const setting = await readPruneSetting(deps.files, deps.home);
  if (!setting.ok) return [notPruned(setting.error.message)];
  if (setting.value === undefined) return [];
  const keepList = await writeKeepList({ files: deps.files, home: deps.home, store: deps.store });
  if (!keepList.ok) return [notPruned(keepList.error.message)];
  return [await runSource(deps, pruneOf(deps, setting.value, keepList.value.path))];
};

export const createCollect =
  (deps: CollectDeps): Collect =>
  async (plugins) => {
    const now = deps.clock.now();
    const startedAt = now.toISOString();
    await startUntold(deps.files, deps.home);
    // The store first: the plan cannot be made without it, and a failure there is the one that stops the run.
    // While a store sync runs, a second ask-marcel-office-sync on the same store is not started.
    const { read, held } = await readBusySync(deps, now);
    const zone = held === undefined ? await storeZone(deps, now) : NO_ZONE;
    const [store, ...lost] = held === undefined ? await storeRun(deps, read?.sync, zone.flags, startedAt) : ([busy(held.since)] as const);
    const storeBusy = store.status === 'busy';
    const sources = [store, ...lost, ...(await pruneRun(deps, store)), ...(await runAll(deps, scriptsOf(plugins)))];
    const endedAt = deps.clock.now().toISOString();
    const failed = sources.filter((source) => source.status === 'failed').length;
    const stored = store.status === 'done';
    deps.logger.info('collect.done', { ok: stored, done: sources.length - failed, failed });
    const agentPlugins = plugins.filter((plugin) => plugin.kind === 'agent').map((plugin) => plugin.name);
    const off = deps.waiting === undefined || deps.waiting.length === 0 ? {} : { waitingPlugins: deps.waiting };
    return ok({ ok: stored, startedAt, endedAt, storeBusy, sources, agentPlugins, ...off, ...zone.said });
  };
