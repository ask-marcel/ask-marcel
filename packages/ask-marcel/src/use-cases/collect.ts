import { LAST_TRY } from '../domain/plain-reason.ts';
import type { OffPlugin } from '../domain/off-plugins.ts';
import { keepRunsFlags } from '../domain/problem-file.ts';
import type { Plugin, ScriptPlugin } from '../domain/plugin.ts';
import { linesOf } from '../domain/plugin-lines.ts';
import type { RestingPlugin } from '../domain/plugin-times.ts';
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
import type { PluginRest } from './rest-plugins.ts';
import { restPlugins } from './rest-plugins.ts';
import { keepChangedNotes } from './changed-notes.ts';
import { roundsToAsk, settleAsked } from './first-copy.ts';
import { lookForLate } from './late-sources.ts';
import { freshCopy, smallFetch } from './small-fetch.ts';
import { isStoreSetUp } from './store-set-up.ts';
import type { StoreZone } from './store-zone.ts';
import { NO_ZONE, storeZone } from './store-zone.ts';
import { askedEndOf, HELD_EXIT, HELD_REASON, holderOfStore, readBusySync } from './store-busy.ts';
import { keepGiven, todoListsFlags } from './all-todo-lists.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import type { NotComplete } from './waiting-mail.ts';
import { notCompleteOf } from './waiting-mail.ts';
import { stopWords } from '../domain/stop-place.ts';

const MS_IN_SECOND = 1000;
// ask-marcel-office-sync ends the copy by itself after 29 minutes when nobody watches. Then 4 for the look for new places: 3 for the look, and
// up to 50 seconds in which it waits for the store. This limit is only for a sync tool that does not end.
const SYNC_LIMIT_MS = 2_040_000;
const PLUGIN_LIMIT_MS = 900_000;
const MS_IN_MINUTE = 60_000;
// ask-marcel-office-sync ends with 3 when the update finished and some items failed: it tries them again in the next run.
const SYNC_DONE: ReadonlySet<number> = new Set([0, 3]);
const PLUGIN_DONE: ReadonlySet<number> = new Set([0]);

// `busy`: a store sync runs, so ask-marcel-office-sync was not started.
export type SourceRun =
  | ({ readonly source: string; readonly status: 'done'; readonly seconds: number } & NotComplete)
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
  // Only when plugins ran side by side: the time from the first start to the last end. The sum of their rows is more.
  readonly pluginSeconds?: number;
  // The plugins that no script collects: the agent of the skill obeys their rules.
  readonly agentPlugins: ReadonlyArray<string>;
  // Only when a plugin waits for the owner's yes: this collect did not start it. It does not change `ok`.
  readonly waitingPlugins?: ReadonlyArray<OffPlugin>;
  // Only when a plugin was not started, because its `every_hours` are not over: the plan uses its files as they are.
  readonly restingPlugins?: ReadonlyArray<RestingPlugin>;
  // Only when the store did not get the zone of the profile, or gets another zone than it had: the line for the agent.
  readonly zoneKept?: string;
  readonly zoneChanged?: string;
  // Only when this collect asked for mail, calendar, chats and tasks alone: the start of the last complete update. The other
  // sources are as old as that.
  readonly restAsOf?: string;
};

export type CollectDeps = {
  readonly files: Files;
  readonly processes: Processes;
  // What starts the plugins, when it is another one: a plugin is stopped with Ask Marcel, and the sync tool goes on to its end.
  readonly pluginProcesses?: Processes;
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
  // The owner wants each source updated, also when the last complete update is fresh.
  readonly isComplete?: boolean;
  // An update with no plan: nobody reads its summary. A source of the first copy that is not found is told there one time, so the
  // next plan asks for it. And a source that fails brings no complete update before its time.
  readonly isBackground?: boolean;
};

export type Collect = (plugins: ReadonlyArray<Plugin>) => Promise<Result<CollectSummary, StepError>>;

// `ask-marcel-office-sync update` syncs only the sources already in the store: on a store with no source it does nothing and ends with 0.
export const NO_STORE = 'the store is not set up: run store-setup first';
const NOT_SET_UP: SourceRun = { source: 'ask-marcel-office-sync', status: 'failed', seconds: 0, reason: NO_STORE };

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

// `isStopped`: at its time limit.
type Failure = { readonly status: 'failed' | 'busy'; readonly reason: string; readonly isStopped?: boolean };

// Why a source failed, in the words of the program: its last line says more than its exit code.
const endOf = ({ exitCode, output }: ProcessRun): string => `exit code ${exitCode}: ${output.trim().split('\n').at(-1)}`;
const failureOf = async (deps: CollectDeps, source: Source): Promise<Failure | undefined> => {
  const run = await deps.processes.run(source.command, { cwd: deps.workspace, timeoutMs: source.timeoutMs });
  if (!run.ok) return { status: 'failed', reason: stopWords(run.error.message, run.error.output), isStopped: run.error.kind === 'timed-out' };
  if (source.done.has(run.value.exitCode)) return undefined;
  if (run.value.exitCode === source.heldExit) return { status: 'busy', reason: HELD_REASON };
  return { status: 'failed', reason: endOf(run.value) };
};

type Ran = { readonly row: SourceRun; readonly isStopped: boolean };
const timedRun = async (deps: CollectDeps, source: Source): Promise<Ran> => {
  const started = deps.clock.now().getTime();
  const failure = await failureOf(deps, source);
  const seconds = Math.round((deps.clock.now().getTime() - started) / MS_IN_SECOND);
  if (failure === undefined) return { row: { source: source.source, status: 'done', seconds }, isStopped: false };
  const { status, reason, isStopped = false } = failure;
  return { row: { source: source.source, status, seconds, reason }, isStopped };
};
const runSource = async (deps: CollectDeps, source: Source): Promise<SourceRun> => {
  const { row } = await timedRun(deps, source);
  return row;
};

const runScript = async (deps: CollectDeps, plugin: ScriptPlugin, keep: PluginRest['keep']): Promise<SourceRun> => {
  const source = scriptOf(plugin);
  if ('status' in source) return source;
  const { row, isStopped } = await timedRun({ ...deps, processes: deps.pluginProcesses ?? deps.processes }, source);
  const ended = row.status === 'done' ? 'done' : 'failed';
  await keep(plugin.name, isStopped ? 'stopped' : ended);
  return row;
};

// How many plugins run at the same time at most: each one can start a browser of its own.
const SIDE_BY_SIDE = 3;

// The lines of plugins beside each other, and in each line one plugin after the other: some sources refuse parallel connections. The
// rows keep the order of the plugins, whichever ends first.
const runScripts = async (deps: CollectDeps, { due, keep }: PluginRest): Promise<{ readonly rows: ReadonlyArray<SourceRun>; readonly pluginSeconds?: number }> => {
  const scripts = due.filter((plugin) => plugin.kind === 'script');
  const rows = new Map<string, SourceRun>();
  const waiting = [...linesOf(scripts, deps.workspace)];
  const started = waiting.length > 1 ? deps.clock.now().getTime() : undefined;
  const work = async (): Promise<void> => {
    for (let line = waiting.shift(); line !== undefined; line = waiting.shift()) for (const plugin of line) rows.set(plugin.name, await runScript(deps, plugin, keep));
  };
  await Promise.all(Array.from({ length: SIDE_BY_SIDE }, async () => work()));
  const all = scripts.flatMap(({ name }) => rows.get(name) ?? []);
  return started === undefined ? { rows: all } : { rows: all, pluginSeconds: Math.round((deps.clock.now().getTime() - started) / MS_IN_SECOND) };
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
  if (deps.isBackground === true) return [];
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

// The small fetch, when the rest of the copy is fresh, with the start of the update that made it so. Nothing: the complete
// update runs. A new zone and a new choice of the To Do lists are for each source, so they need the complete one.
const smallRun = async (deps: CollectDeps, zone: StoreZone, now: Date): Promise<{ readonly run: SourceRun; readonly restAsOf: string } | undefined> => {
  const complete = deps.isComplete === true || zone.said.zoneChanged !== undefined ? undefined : await freshCopy(deps, now);
  if (complete === undefined) return undefined;
  const started = deps.clock.now().getTime();
  const isEnough = await smallFetch(deps, complete, zone.flags);
  await keepChangedNotes(deps, now);
  const seconds = Math.round((deps.clock.now().getTime() - started) / MS_IN_SECOND);
  return isEnough ? { run: { source: 'ask-marcel-office-sync', status: 'done', seconds }, restAsOf: complete.at } : undefined;
};

// The update, and then a row for each source of the first copy that the sync tool did not find.
type Runs = { readonly rows: readonly [SourceRun, ...ReadonlyArray<SourceRun>]; readonly restAsOf?: string };
const storeRun = async (deps: CollectDeps, sync: StoreSync | undefined, zone: StoreZone, now: Date): Promise<Runs> => {
  if (!(await isStoreSetUp(deps.files, deps.store))) return { rows: [NOT_SET_UP] };
  // What is missing now can come with this update, and then `changes` must know that it was missing.
  await lookForLate(deps, { state: undefined, at: now.toISOString() });
  const choice = await todoListsFlags(deps, sync);
  // A set-up can have run since the last collect.
  await keepChangedNotes(deps, now);
  const small = choice.length > 0 ? undefined : await smallRun(deps, zone, now);
  if (small !== undefined) return { rows: [small.run, ...(await askAgain(deps, sync, zone.flags))], restAsOf: small.restAsOf };
  const run = await runSource(deps, storeOf(deps, [...choice, ...zone.flags]));
  await keepChangedNotes(deps, now);
  if (run.status !== 'done') return { rows: [run] };
  if (choice.length > 0) await keepGiven(deps);
  return { rows: [run, ...(await askAgain(deps, sync, zone.flags))] };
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
  const run = await runSource(deps, pruneOf(deps, setting.value, keepList.value.path));
  // Also after a prune that failed: it can have moved some files before.
  await keepChangedNotes(deps, deps.clock.now());
  return [run];
};

// Where the cursor of the next run starts. An update that another program started after the one of this collect can write a file
// beside its place now, with a time before the end of the collect, and put it in its place after `changes` looked. So the
// collect then ends for the cursor just before that update began: its news can come two times, and is never lost.
const BEFORE_MS = 1000;
const endOfCollect = async (deps: CollectDeps, startedAt: string): Promise<string> => {
  const now = deps.clock.now();
  const holder = await holderOfStore(deps, deps.store, now);
  if (holder === undefined) return now.toISOString();
  const before = Math.min(now.getTime(), Date.parse(holder.since) - BEFORE_MS);
  return new Date(Math.max(before, Date.parse(startedAt))).toISOString();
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
    const { rows, restAsOf }: Runs = held === undefined ? await storeRun(deps, read?.sync, zone, now) : { rows: [busy(held.since)] };
    const [store, ...lost] = rows;
    const storeBusy = store.status === 'busy';
    const row = store.status === 'done' ? { ...store, ...(await notCompleteOf(deps, startedAt, restAsOf)) } : store;
    const rest = await restPlugins(deps, plugins, now);
    const pruned = await pruneRun(deps, store);
    const { rows: scripts, ...time } = await runScripts(deps, rest);
    const sources = [row, ...lost, ...pruned, ...scripts];
    const endedAt = await endOfCollect(deps, startedAt);
    const failed = sources.filter((source) => source.status === 'failed').length;
    const stored = store.status === 'done';
    const age = restAsOf === undefined ? {} : { restAsOf };
    deps.logger.info('collect.done', { ok: stored, done: sources.length - failed, failed, ...age });
    const agentPlugins = plugins.filter((plugin) => plugin.kind === 'agent').map((plugin) => plugin.name);
    const off = deps.waiting === undefined || deps.waiting.length === 0 ? {} : { waitingPlugins: deps.waiting };
    const resting = rest.resting.length === 0 ? {} : { restingPlugins: rest.resting };
    return ok({ ok: stored, startedAt, endedAt, storeBusy, sources, ...time, agentPlugins, ...off, ...resting, ...zone.said, ...age });
  };
