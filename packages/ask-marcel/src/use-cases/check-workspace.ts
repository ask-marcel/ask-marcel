import { openSizesIn } from './accept-sizes.ts';
import type { OverLimit } from '../domain/memory-limits.ts';
import type { StaleFollowUp } from '../domain/stale-follow-ups.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import type { WaitingPlugin } from '../domain/plugin-approval.ts';
import type { InvalidPlugin, PluginList } from './list-plugins.ts';
import { itemsFaultAt } from './lost-items.ts';
import { staleIn } from './memory-sizes.ts';
import type { MoveNews } from './move-news.ts';
import { readMoveNews } from './move-news.ts';
import type { Clock } from './ports/clock.ts';
import type { OwnerNow } from './owner-now.ts';
import { ownerNow } from './owner-now.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';
import type { FoundTool, Tools } from './ports/tools.ts';
import { findTools, PACKAGE_TOOLS } from './find-tools.ts';
import type { Processes } from './ports/processes.ts';
import { isStoreSetUp } from './store-set-up.ts';
import { readPruneSetting } from './read-prune-setting.ts';
import { keptSkipOf } from '../domain/store-prune.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import { copyFromOf } from '../domain/store-sync.ts';
import type { NotCopied } from './first-copy.ts';
import { firstCopyNow, isMailMissing, notCopiedOf } from './first-copy.ts';
import type { SetUpAgain } from './set-up-again.ts';
import { setUpAgainAt } from './set-up-again.ts';
import type { Holder } from './store-busy.ts';
import { readBusySync } from './store-busy.ts';
import type { SyncRead } from './store-sync.ts';
import { storeSettingsPath } from './store-settings.ts';

// The memory files the owner must give before the first run.
export const REQUIRED_MEMORY: ReadonlyArray<string> = ['folder-rules.md'];

// A program that a research tool calls and that is not on the PATH.
export type MissingResearchTool = { readonly plugin: string; readonly command: string };

export type Readiness = {
  readonly ready: boolean;
  // False when the workspace has no memory folder: a new workspace. The skill then starts its first-run questions.
  readonly setUp: boolean;
  // False when the ask-marcel-office-sync store has no source yet: the skill runs store-setup before the first collect.
  readonly storeSetUp: boolean;
  // The last store sync that store-setup started, or null. `running` is true only while its process runs within the limit of 4 hours.
  readonly storeSync: StoreSyncReport | null;
  // The sources that the owner asked for and that are not in the store yet, each with its reason in plain words. Only when
  // there are some: each collect asks for them again. `ready` is false while the mail is one of them.
  readonly notCopied?: ReadonlyArray<NotCopied>;
  // A set-up for older days that did not come so far, until the skill offered it to the owner (`set-up-again.ts`).
  readonly setUpAgain?: SetUpAgain;
  // The first day that the copy holds (`2026-11-16`), or `all`. Absent when it is not known.
  readonly copyFrom?: string;
  // The size of the store in MB (null when it cannot be measured; 0 with no store), and the days of its size limit
  // (`store-prune`, null with no limit). `keptSkip`: the kinds of source that `.sync-settings.json` keeps out of each prune,
  // so that the limit does not cover them. They do not change `ready`.
  readonly store: { readonly megabytes: number | null; readonly pruneDays: number | null; readonly keptSkip: ReadonlyArray<string> };
  // The old workspace folder `.auto-chef/` when it is there: the move at the start of each command did not take it. `ready`
  // is false until the owner looked at it. `check` itself copies and moves nothing. Else null.
  readonly oldWorkspace: string | null;
  readonly missingTools: ReadonlyArray<string>;
  // Each tool of the package that a run can start: its path, its place (package or PATH) and its version.
  readonly tools: ReadonlyArray<FoundTool>;
  readonly missingMemory: ReadonlyArray<string>;
  // Why the open work cannot be read, only when it cannot: no plan can come then, so `ready` is false.
  readonly itemsUnread?: string;
  // The day and the hour of the owner: an agent knows only the ones of its computer.
  readonly ownerNow?: OwnerNow;
  readonly invalidPlugins: ReadonlyArray<InvalidPlugin>;
  // Only when a plugin is new or changed since the owner's yes: the run goes on without it, so it does not change `ready`.
  readonly waitingPlugins?: ReadonlyArray<WaitingPlugin>;
  // A file over its size limit. It does not change `ready`: phase 1 runs, and the clean-up is the first question of phase 2.
  readonly overLimit: ReadonlyArray<OverLimit>;
  // A rule or agent plugin with no Proof line: a warning, as `overLimit`. It does not change `ready`.
  readonly noProof: ReadonlyArray<string>;
  // An open follow-up older than 60 days: the owner closes it or keeps it.
  readonly staleFollowUps: ReadonlyArray<StaleFollowUp>;
  // A research tool does not stop the daily run, so this list does not change `ready`.
  readonly missingResearchTools: ReadonlyArray<MissingResearchTool>;
  // After the workspace folder got its new name, until the skill showed it to the owner and deleted `moved.json`.
  readonly moved?: MoveNews;
};

export type StoreSyncReport = {
  readonly status: 'running' | 'done' | 'failed';
  readonly running: boolean;
  readonly background: boolean;
  readonly startedAt: string;
  readonly sources: ReadonlyArray<string>;
  readonly endedAt: string | null;
  readonly exitCode: number | null;
  readonly lastLine: string;
};

// A sync that no running `store-setup` knows. It has the sources of the record only when the record has no end: that sync goes on.
const heldReport = (read: SyncRead | undefined, { since }: Holder): StoreSyncReport => {
  const open = read?.sync.end === null ? read.sync : { background: false, sources: [] };
  return { status: 'running', running: true, background: open.background, startedAt: since, sources: open.sources, endedAt: null, exitCode: null, lastLine: '' };
};

const reportOf = (read: SyncRead | undefined, held: Holder | undefined): StoreSyncReport | null => {
  if (held !== undefined) return heldReport(read, held);
  if (read === undefined) return null;
  const { sync, status, lastLine } = read;
  const end = sync.end;
  return {
    status,
    running: status === 'running',
    background: sync.background,
    startedAt: sync.startedAt,
    sources: sync.sources,
    endedAt: end?.endedAt ?? null,
    exitCode: end?.exitCode ?? null,
    lastLine,
  };
};

export type CheckWorkspaceDeps = {
  readonly files: Files;
  readonly tools: Tools;
  readonly logger: Logger;
  readonly memoryFolder: string;
  readonly storeFolder: string;
  readonly pluginsFolder: string;
  readonly clock: Clock;
  readonly processes: Processes;
  // The record of the last store sync, `.marcel/store-sync.json`.
  readonly marker: string;
  // The workspace folder `.marcel/`, and the old folder `.auto-chef/`.
  readonly home: string;
  // The folder of the plans. Not given: no plan tells that there was open work.
  readonly workspace?: string;
  readonly oldHome: string;
  // The old folder that is there beside the new one, as the move at the start of the command saw it.
  readonly leftBehind?: string | null;
  // The IANA zone of this computer: the last choice for the zone of the owner.
  readonly computerZone?: string;
};

export type CheckWorkspace = (plugins: PluginList) => Promise<Result<Readiness, StepError>>;

const missingOf = async (names: ReadonlyArray<string>, isThere: (name: string) => Promise<boolean>): Promise<ReadonlyArray<string>> => {
  const checked = await Promise.all(names.map(async (name) => ({ name, there: await isThere(name) })));
  return checked.filter((entry) => !entry.there).map((entry) => entry.name);
};

const BYTES_IN_MB = 1_048_576;

// The size of the store, with one decimal, and the days of its size limit. Neither stops check.
const storeSizeOf = async (deps: CheckWorkspaceDeps): Promise<Readiness['store']> => {
  const bytes = await deps.files.folderBytes(deps.storeFolder);
  const setting = await readPruneSetting(deps.files, deps.home);
  const pruneDays = setting.ok ? (setting.value?.days ?? null) : null;
  const settings = await deps.files.readText(await storeSettingsPath(deps.files, deps.storeFolder));
  const keptSkip = keptSkipOf(settings.ok ? settings.value : '');
  if (bytes.ok) return { megabytes: Math.round((bytes.value / BYTES_IN_MB) * 10) / 10, pruneDays, keptSkip };
  return { megabytes: bytes.error.kind === 'not-found' ? 0 : null, pruneDays, keptSkip };
};

const hasMemory = async (deps: CheckWorkspaceDeps, file: string): Promise<boolean> => {
  const text = await deps.files.readText(`${deps.memoryFolder}/${file}`);
  return text.ok;
};

const researchProgramsOf = (plugins: PluginList): ReadonlyArray<MissingResearchTool> =>
  plugins.plugins.flatMap((plugin) => (plugin.kind === 'tool' && plugin.command !== undefined ? { plugin: plugin.name, command: plugin.command } : []));

const missingResearchOf = async (deps: CheckWorkspaceDeps, plugins: PluginList): Promise<ReadonlyArray<MissingResearchTool>> => {
  const programs = researchProgramsOf(plugins);
  const { missing } = await findTools(
    deps.tools,
    programs.map((program) => program.command)
  );
  return programs.filter((program) => missing.includes(program.command));
};

const isThere = async (files: Files, path: string): Promise<boolean> => {
  const there = await files.exists(path);
  return there.ok && there.value;
};

const oldWorkspaceOf = async (deps: CheckWorkspaceDeps): Promise<string | null> =>
  (await isThere(deps.files, deps.oldHome)) && !(await isThere(deps.files, deps.home)) ? deps.oldHome : null;

type CopyState = { readonly isMailMissing: boolean; readonly names: Pick<Readiness, 'notCopied' | 'setUpAgain' | 'copyFrom'> };

type SyncNow = { readonly sync: StoreSync | undefined; readonly isRunning: boolean };
const copyStateOf = async (deps: CheckWorkspaceDeps, storeSetUp: boolean, { sync, isRunning }: SyncNow): Promise<CopyState> => {
  // A store with nothing in it and no list gets the whole set-up: no source of it is missing.
  if (!storeSetUp) return { isMailMissing: false, names: {} };
  const places = { files: deps.files, store: deps.storeFolder, home: deps.home };
  const copy = await firstCopyNow(places, sync);
  // While a sync runs, it can still bring the days.
  const again = isRunning ? undefined : await setUpAgainAt(places);
  const [notCopied, copyFrom] = [notCopiedOf(copy.missing), copyFromOf(sync)];
  return {
    isMailMissing: isMailMissing(copy),
    names: { ...(notCopied.length > 0 && { notCopied }), ...(again !== undefined && { setUpAgain: again }), ...(copyFrom !== undefined && { copyFrom }) },
  };
};

const itemsUnreadIn = async (deps: CheckWorkspaceDeps): Promise<Pick<Readiness, 'itemsUnread'>> => {
  const itemsUnread = await itemsFaultAt(deps);
  return itemsUnread === undefined ? {} : { itemsUnread };
};

const waitingIn = ({ waiting = [] }: PluginList): Pick<Readiness, 'waitingPlugins'> => (waiting.length > 0 ? { waitingPlugins: waiting } : {});

export const createCheckWorkspace =
  (deps: CheckWorkspaceDeps): CheckWorkspace =>
  async (plugins) => {
    const { found: tools, missing: missingTools } = await findTools(deps.tools, PACKAGE_TOOLS);
    const missingMemory = await missingOf(REQUIRED_MEMORY, (file) => hasMemory(deps, file));
    const overLimit = await openSizesIn(deps.files, deps);
    const storeSetUp = await isStoreSetUp(deps.files, deps.storeFolder);
    const now = deps.clock.now();
    const { read, held } = await readBusySync({ ...deps, store: deps.storeFolder }, now);
    const storeSync = reportOf(read, held);
    const firstCopy = await copyStateOf(deps, storeSetUp, { sync: read?.sync, isRunning: held !== undefined });
    const store = await storeSizeOf(deps);
    const oldWorkspace = deps.leftBehind === undefined ? await oldWorkspaceOf(deps) : deps.leftBehind;
    const moved = await readMoveNews(deps.files, deps.home);
    const unread = await itemsUnreadIn(deps);
    const ready =
      unread.itemsUnread === undefined &&
      storeSetUp &&
      !firstCopy.isMailMissing &&
      oldWorkspace === null &&
      [missingTools, missingMemory, plugins.invalid].every((list) => list.length === 0);
    deps.logger.info('workspace.checked', { ready, missingTools: missingTools.length, missingMemory: missingMemory.length, invalidPlugins: plugins.invalid.length });
    return ok({
      ready,
      ...(deps.computerZone !== undefined && { ownerNow: await ownerNow(deps.files, { memory: deps.memoryFolder, store: deps.storeFolder }, now, deps.computerZone) }),
      setUp: await isThere(deps.files, deps.memoryFolder),
      storeSetUp,
      storeSync,
      ...firstCopy.names,
      store,
      oldWorkspace,
      missingTools,
      tools,
      missingMemory,
      ...unread,
      invalidPlugins: plugins.invalid,
      ...waitingIn(plugins),
      overLimit,
      noProof: plugins.noProof,
      staleFollowUps: await staleIn(deps.files, deps.memoryFolder, now),
      missingResearchTools: await missingResearchOf(deps, plugins),
      ...(moved !== undefined && { moved }),
    });
  };
