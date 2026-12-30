#!/usr/bin/env bun
import path from 'node:path';
import packageJson from '../package.json' with { type: 'json' };
import {
  EXIT_BAD_OPTIONS,
  EXIT_DONE,
  EXIT_DONE_WITH_FAILURES,
  EXIT_STOPPED,
  exitCodeOfBackup,
  exitCodeOfCollect,
  exitCodeOfWriteApply,
  exitCodeOfWritePlan,
  exitCodeOfWriteUndo,
} from './composition/exit-code.ts';
import { bunFormNow } from './composition/bun-start.ts';
import { CATALOG } from './composition/catalog.ts';
import type { Options } from './composition/options.ts';
import { parseOptions, windowOf, workspaceOf } from './composition/options.ts';
import { backupFor, settleIn } from './composition/backup.ts';
import { jobFor } from './composition/job.ts';
import { updatesFor, userFolderOf } from './composition/updates.ts';
import { setUpCommandOf } from './composition/set-up-command.ts';
import { BUN_CONFIG, BUN_LAUNCHER, BUN_START, BUN_TSCONFIG } from './domain/bun-start.ts';
import { NEW_HOME } from './domain/old-names.ts';
import type { OffPlugin } from './domain/off-plugins.ts';
import { offPluginsOf } from './domain/off-plugins.ts';
import type { Result } from './domain/result.ts';
import { restedNotice } from './domain/unused.ts';
import { localOf } from './domain/zone-time.ts';
import { formatError } from './domain/utilities/format-error.ts';
import { createSystemClock } from './infra/clock-system.ts';
import { createBunFileHashes } from './infra/file-hashes-bun.ts';
import { createBunFiles } from './infra/files-bun.ts';
import { createBunFolderMove } from './infra/folder-move-bun.ts';
import { createWinstonLogger } from './infra/logger.ts';
import { createBunProcesses } from './infra/processes-bun.ts';
import { stopFirst } from './infra/stop-signals.ts';
import { createOfficeStore } from './infra/store-office.ts';
import { commandOf, createBunTools, ownProgramOf, toolVersionsOf } from './infra/tools-bun.ts';
import { renderChanges } from './presenter/render-changes.ts';
import { renderCollect } from './presenter/render-collect.ts';
import { renderContextFile } from './presenter/render-context-file.ts';
import { renderItems, renderOpenItems } from './presenter/render-items.ts';
import { renderNewPlaces } from './presenter/render-new-places.ts';
import { renderPeople, renderPeopleInput } from './presenter/render-people.ts';
import { renderWords, renderWordsInput } from './presenter/render-words.ts';
import { renderStorePrune } from './presenter/render-store-prune.ts';
import { renderDiff } from './presenter/render-diff.ts';
import { renderDone } from './presenter/render-done.ts';
import { renderPaths } from './presenter/render-paths.ts';
import { renderPlan } from './presenter/render-plan.ts';
import { renderApproval, renderCatalog, renderDraft, renderPlugins, renderRefusal, renderShown } from './presenter/render-plugins.ts';
import { renderReadiness } from './presenter/render-readiness.ts';
import { renderSnapshot } from './presenter/render-snapshot.ts';
import { renderStoreSetup, renderStoreSetupStart } from './presenter/render-store-setup.ts';
import { renderTidy } from './presenter/render-tidy.ts';
import { renderUpdate, renderUpdateLine, renderUpdateQuestion } from './presenter/render-update.ts';
import { renderWriteApply } from './presenter/render-write-apply.ts';
import { renderWritePlan } from './presenter/render-write-plan.ts';
import { renderWriteUndo } from './presenter/render-write-undo.ts';
import type { ApprovalDeps } from './use-cases/approve-plugins.ts';
import { createAcceptSizes } from './use-cases/accept-sizes.ts';
import { createApprovedPlugins, createApprovePlugins } from './use-cases/approve-plugins.ts';
import { createChanges } from './use-cases/changes.ts';
import { createCheckWorkspace } from './use-cases/check-workspace.ts';
import { createCollectToFile } from './use-cases/collect-file.ts';
import type { CollectDeps } from './use-cases/collect.ts';
import { createCollect } from './use-cases/collect.ts';
import { createContextFile } from './use-cases/context-file.ts';
import type { Alone } from './use-cases/alone.ts';
import { createAlone } from './use-cases/alone.ts';
import { createItems, createItemsAlone } from './use-cases/items.ts';
import { answerNewPlaces, showNewPlaces } from './use-cases/new-places.ts';
import { createPeople } from './use-cases/people.ts';
import { applyPeopleInput } from './use-cases/people-input.ts';
import { refreshWords } from './use-cases/words.ts';
import { applyWordsInput } from './use-cases/words-input.ts';
import { createStorePrune } from './use-cases/store-prune.ts';
import { createDiff } from './use-cases/diff.ts';
import { createDone } from './use-cases/done.ts';
import { BACKGROUND, backgroundAt, createBackground } from './use-cases/background.ts';
import { createBackgroundTick } from './use-cases/background-tick.ts';
import { createWaitingCollect } from './use-cases/wait-for-update.ts';
import { createSignedInCollect } from './use-cases/keep-signed-in.ts';
import type { SignedInCollect } from './use-cases/keep-signed-in.ts';
import { renderJob } from './presenter/render-job.ts';
import { createJobCheckedCollect } from './use-cases/start-job-check.ts';
import { JOB } from './use-cases/background-job.ts';
import { renderBackup } from './presenter/render-backup.ts';
import { renderBackground, renderTick } from './presenter/render-background.ts';
import { createPlannedDone } from './use-cases/plan-before-close.ts';
import { createClosingDone, createOpeningCollect } from './use-cases/open-plan.ts';
import type { ListPlugins, PluginList } from './use-cases/list-plugins.ts';
import { accountedOf, createListPlugins } from './use-cases/list-plugins.ts';
import { createLayFromCatalog, createListCatalog } from './use-cases/plugin-catalog.ts';
import { createApproveShown, createPluginDraft, createRefuseShown } from './use-cases/plugin-draft.ts';
import type { MovedWorkspace } from './use-cases/move-workspace.ts';
import { createMoveWorkspace } from './use-cases/move-workspace.ts';
import type { OwnerNow } from './use-cases/owner-now.ts';
import { ownerNow } from './use-cases/owner-now.ts';
import { createPaths } from './use-cases/paths.ts';
import { createPlan } from './use-cases/plan.ts';
import type { StepError } from './use-cases/ports/step-error.ts';
import { createAskedBefore } from './use-cases/sign-in-asked.ts';
import { createSnapshot } from './use-cases/snapshot.ts';
import type { StoreSetup } from './use-cases/store-setup.ts';
import { createStoreSetup } from './use-cases/store-setup.ts';
import { busyNow } from './use-cases/store-busy.ts';
import { createTidy } from './use-cases/tidy.ts';
import { createApplyAlone, createUndoAlone } from './use-cases/one-write.ts';
import { createWriteApply } from './use-cases/write-apply.ts';
import { createWritePlan } from './use-cases/write-plan.ts';
import { createWriteUndo } from './use-cases/write-undo.ts';

const files = createBunFiles();
const logger = createWinstonLogger('warn');

// The tools of the package are in the program of the package (ask-marcel.exe, or ask-marcel on Linux and Mac) or in
// its folder, and VERSION.json is one folder up. A run starts these tools before the ones on the PATH.
// In the package for Bun, the program is a file that Bun runs.
const bun = bunFormNow();
const ownProgram = bun === undefined ? ownProgramOf(process.execPath) : path.join(bun.folder, BUN_START);
// The files that a plugin can name to start Ask Marcel.
const ownFiles = bun === undefined ? ownProgram : [BUN_START, BUN_LAUNCHER, BUN_CONFIG, BUN_TSCONFIG].map((name) => path.join(bun.folder, name));
const versionFile = ownProgram === undefined ? undefined : await files.readText(path.join(path.dirname(ownProgram), '..', 'VERSION.json'));
// The one exe of the package holds the tools too: its entry names them (scripts/package/one-exe.ts).
const inside = (globalThis as { readonly askMarcelInsideTools?: ReadonlyArray<string> }).askMarcelInsideTools ?? [];
const places = { ownProgram, inside, ...(bun !== undefined && { start: bun.command }) };
const tools = createBunTools({ ...places, versions: versionFile?.ok === true ? toolVersionsOf(versionFile.value) : {} });
const processes = createBunProcesses((program) => commandOf(places, program));
// The command that starts ask-marcel again (store-setup --background): the exe, or bun with the main module.
const self = bun?.command ?? (ownProgram === undefined ? [process.execPath, Bun.main] : [process.execPath]);
const job = jobFor({ processes, logger, self, isPackage: ownProgram !== undefined, platform: process.platform, environment: process.env });

// Each command gets only the plugins that the owner said yes to. The plugins folder is `<workspace>/.marcel/plugins`.
const approvalOf = (pluginsFolder: string): ApprovalDeps => {
  const home = path.dirname(pluginsFolder);
  const listAll = createListPlugins({ files, logger, pluginsFolder });
  return {
    files,
    hashes: createBunFileHashes(),
    clock: createSystemClock(),
    logger,
    workspace: path.dirname(home),
    approvalsFile: `${home}/plugins-approved.json`,
    listAll,
    ...(ownFiles !== undefined && { ownProgram: ownFiles }),
  };
};
const listPluginsOf = (pluginsFolder: string): ListPlugins => createApprovedPlugins(approvalOf(pluginsFolder));
// The plugins that wait for the yes. A folder that cannot be listed gives none here: `check` and `collect` name that fault.
const offPluginsIn = async (pluginsFolder: string): Promise<ReadonlyArray<OffPlugin>> => {
  const list = await listPluginsOf(pluginsFolder)();
  return offPluginsOf(list.ok ? list.value.waiting : []);
};
// A folder that cannot be listed can hold a plugin.
const hasPluginsIn = async (pluginsFolder: string): Promise<boolean> => {
  const list = await listPluginsOf(pluginsFolder)();
  return !list.ok || list.value.plugins.length + list.value.invalid.length + (list.value.waiting ?? []).length > 0;
};
// The zone of this computer: the last choice for a time of the owner, after the profile and the store.
const computerZoneNow = (): string => new Intl.DateTimeFormat().resolvedOptions().timeZone;

// stdout carries the answer of the command and nothing else: the logs go to stderr.
const print = (text: string): void => {
  process.stdout.write(`${text}\n`);
};

// Prints the answer of a step and gives its exit code, or says where the step stopped.
const answer = <T>(step: Result<T, StepError>, render: (value: T) => string, exitCode: (value: T) => number): number => {
  if (!step.ok) {
    print(`failed at ${step.error.step}: ${step.error.message}`);
    return EXIT_STOPPED;
  }
  print(render(step.value));
  return exitCode(step.value);
};

// The steps of a run that read the collect file or the store, and need no plugin list.
type StepOptions = Extract<Options, { readonly command: 'changes' | 'done' | 'snapshot' | 'diff' | 'store-setup' }>;
// The commands of the workspace files: the context file, the size limit of the store, the items and the plan file.
type WorkspaceOptions = Extract<Options, { readonly command: 'context-file' | 'store-prune' | 'items' | 'people' | 'words' | 'new-places' | 'plan' | 'backup' }>;
// The writes of a run in Microsoft 365, through ask-marcel-office-write.
type WriteOptions = Extract<Options, { readonly command: 'write-plan' | 'write-apply' | 'write-undo' }>;
type PluginYes = 'plugins-approve' | 'plugins-refuse' | 'plugins-draft' | 'plugins-catalog';
type OwnOptions = Extract<Options, { readonly command: 'version' | 'paths' | 'update' | PluginYes | 'background-job' }>;
type BackgroundOptions = Extract<Options, { readonly command: 'background' }>;
type PluginOptions = Exclude<Options, StepOptions | WorkspaceOptions | WriteOptions | OwnOptions | BackgroundOptions>;

const STEPS: ReadonlySet<string> = new Set(['changes', 'done', 'snapshot', 'diff', 'store-setup']);
const WORKSPACE_COMMANDS: ReadonlySet<string> = new Set(['context-file', 'store-prune', 'items', 'people', 'words', 'new-places', 'plan', 'backup']);
const isStep = (options: Options): options is StepOptions => STEPS.has(options.command);
const isWorkspace = (options: Options): options is WorkspaceOptions => WORKSPACE_COMMANDS.has(options.command);
const WRITE_COMMANDS: ReadonlySet<string> = new Set(['write-plan', 'write-apply', 'write-undo']);
const isWrite = (options: Options): options is WriteOptions => WRITE_COMMANDS.has(options.command);
const OWN_COMMANDS: ReadonlySet<string> = new Set(['version', 'paths', 'update', 'plugins-approve', 'plugins-refuse', 'plugins-draft', 'plugins-catalog', JOB]);
const isOwn = (options: Options): options is OwnOptions => OWN_COMMANDS.has(options.command);

const runJob = async (isHold: boolean): Promise<number> => {
  if (job === undefined)
    return answer({ ok: false, error: { step: JOB, cause: 'not-possible', message: 'this computer cannot have a job of Ask Marcel yet' } }, String, () => EXIT_STOPPED);
  return isHold ? answer(await job.hold(), renderJob, ({ result }) => (result === 'busy' ? EXIT_STOPPED : EXIT_DONE)) : answer(await job.run(), renderJob, () => EXIT_DONE);
};

type PluginYesOptions = Extract<OwnOptions, { readonly command: PluginYes }>;
const PLUGIN_YES: ReadonlySet<string> = new Set(['plugins-approve', 'plugins-refuse', 'plugins-draft', 'plugins-catalog'] satisfies ReadonlyArray<PluginYes>);
const isPluginYes = (options: Options): options is PluginYesOptions => PLUGIN_YES.has(options.command);

const runPluginYes = async (options: PluginYesOptions): Promise<number> => {
  const deps = { ...approvalOf(options.pluginsFolder), catalog: CATALOG };
  if (options.command === 'plugins-catalog') {
    if (options.name === undefined) return answer({ ok: true, value: await createListCatalog(deps)() }, renderCatalog, () => EXIT_DONE);
    return answer(await createLayFromCatalog(deps)(options.name), renderDraft, () => EXIT_DONE);
  }
  if (options.command === 'plugins-draft') return answer(await createPluginDraft(deps)(options.name), renderDraft, () => EXIT_DONE);
  if (options.command === 'plugins-refuse') return answer(await createRefuseShown(deps)(options.name, options.shown), renderRefusal, () => EXIT_DONE);
  const [name = ''] = options.names;
  if (options.shown !== undefined) return answer(await createApproveShown(deps)(name, options.shown), renderShown, () => EXIT_DONE);
  return answer(await createApprovePlugins(deps)(options.names), renderApproval, () => EXIT_DONE);
};

const runOwn = async (options: OwnOptions): Promise<number> => {
  if (options.command === 'background-job') return runJob(options.isHold);
  if (options.command === 'version') {
    print(packageJson.version);
    return EXIT_DONE;
  }
  const updates = updatesFor({ processes, self, isPackage: ownProgram !== undefined, release: packageJson.release, isBun: bun !== undefined });
  if (options.command === 'update') {
    const { act } = options;
    if (act.kind === 'line') return answer({ ok: true, value: await updates.line() }, renderUpdateLine, () => EXIT_DONE);
    if (act.kind === 'ask') return answer({ ok: true, value: await updates.ask() }, renderUpdateQuestion, () => EXIT_DONE);
    return answer(await updates.run(act), renderUpdate, () => EXIT_DONE);
  }
  if (isPluginYes(options)) return runPluginYes(options);
  const home = `${workspaceOf(process.argv.slice(2), process.cwd())}/${NEW_HOME}`;
  const now = async (): Promise<OwnerNow> => ownerNow(files, { memory: `${home}/memory`, store: `${home}/store` }, createSystemClock().now(), computerZoneNow(), options.zone);
  // The place that notes a use (`noteUse`) is not chosen yet: until then, no update switches itself off.
  const rested = async (): Promise<string | undefined> => {
    const background = await backgroundAt({ files, home });
    const at = background?.restedAt;
    return at === undefined ? undefined : restedNotice(localOf(at, options.zone ?? computerZoneNow()).day);
  };
  const paths = createPaths({ tools, version: packageJson.version, ownerNow: now, ...(job !== undefined && { correctJob: job.correct }), rested, updates });
  return answer(await paths(), renderPaths, () => EXIT_DONE);
};

// The lock for a short change in the `.marcel` folder.
const aloneOn = (home: string, name: string, step: string): Alone =>
  createAlone({ files, folders: createBunFolderMove(), processes, clock: createSystemClock(), pid: process.pid, home, name, step });

const storeSetupIn = ({ store, workspace, marker, home }: Pick<Extract<Options, { readonly command: 'store-setup' }>, 'store' | 'workspace' | 'marker' | 'home'>): StoreSetup =>
  createStoreSetup({ processes, files, reader: createOfficeStore(), clock: createSystemClock(), logger, store, workspace, marker, home, pid: process.pid, self });

const runStep = async (options: StepOptions): Promise<number> => {
  if (options.command === 'changes') {
    // The output folders of the script plugins are part of the change gate.
    const list = await listPluginsOf(options.pluginsFolder)();
    if (!list.ok) return answer(list, renderPlugins, () => EXIT_DONE);
    const deps = {
      files,
      store: createOfficeStore(),
      clock: createSystemClock(),
      logger,
      home: options.home,
      storeFolder: options.store,
      setUpCommand: await setUpCommandOf(tools, self, options),
      computerZone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
      aloneOnItems: aloneOn(options.home, 'items', 'items'),
    };
    const plugins = { plugins: list.value.plugins, accounted: accountedOf(list.value.plugins) };
    const changes = createChanges({ ...deps, ...plugins, workspace: options.workspace, marker: options.marker });
    return answer(await changes(options.collectFile), renderChanges, () => EXIT_DONE);
  }
  if (options.command === 'done') {
    // The receipt checks each rule and agent plugin of the folder now, with the hash of its file.
    const list = await listPluginsOf(options.pluginsFolder)();
    if (!list.ok) return answer(list, renderPlugins, () => EXIT_DONE);
    const agentPlugins = list.value.plugins.filter((plugin) => plugin.kind === 'agent').map((plugin) => plugin.name);
    const places = { home: options.home, workspace: options.workspace, storeFolder: options.store };
    const waiting = (list.value.waiting ?? []).map((plugin) => plugin.name);
    const closing = createDone({ files, logger, ...places, plugins: accountedOf(list.value.plugins), agentPlugins, waiting });
    const own = { files, home: options.home };
    const done = createClosingDone(own, createPlannedDone(own, closing));
    return answer(await done(options.collectFile, options), renderDone, () => EXIT_DONE);
  }
  if (options.command === 'snapshot') {
    const snapshot = createSnapshot({ files, clock: createSystemClock(), logger, home: options.home });
    return answer(await snapshot(options.collectFile, options.inputFile), renderSnapshot, () => EXIT_DONE);
  }
  if (options.command === 'store-setup') {
    const setup = storeSetupIn(options);
    const [window, run] = [windowOf(options), options.run];
    if (run.kind === 'background') return answer(await setup.background(window, options.sources), renderStoreSetupStart, () => EXIT_DONE);
    const synced = run.kind === 'child' ? await setup.child(window, options.sources, run.startedAt) : await setup.wait(window, options.sources);
    return answer(synced, renderStoreSetup, (summary) => (summary.ok ? EXIT_DONE : EXIT_STOPPED));
  }
  const diff = createDiff({ files, store: createOfficeStore(), clock: createSystemClock(), logger, home: options.home, storeFolder: options.store });
  return answer(await diff(options.collectFile), renderDiff, () => EXIT_DONE);
};

// The write tool runs in the workspace folder, so the paths that it gets must not start from this folder.
const absolute = (folder: string): string => path.resolve(folder).replaceAll(path.sep, '/');

const runWrite = async (options: WriteOptions): Promise<number> => {
  const [workspace, home] = [absolute(options.workspace), absolute(options.home)];
  if (options.command === 'write-plan') {
    const writePlan = createWritePlan({ files, processes, clock: createSystemClock(), logger, workspace, home, alone: aloneOn(home, 'write-plan', 'writePlan') });
    return answer(await writePlan(options.collectFile), renderWritePlan, exitCodeOfWritePlan);
  }
  const lock = { files, folders: createBunFolderMove(), processes, clock: createSystemClock(), home, pid: process.pid };
  if (options.command === 'write-undo') {
    const writeUndo = createUndoAlone(lock, createWriteUndo({ files, processes, clock: createSystemClock(), logger, workspace, home, pid: process.pid }));
    return answer(await writeUndo(options.batch, options.lines, options.apply), renderWriteUndo, exitCodeOfWriteUndo);
  }
  const deps = { files, processes, clock: createSystemClock(), logger, workspace, home, store: absolute(options.store), pid: process.pid };
  const writeApply = createApplyAlone(lock, createWriteApply(deps));
  return answer(await writeApply(options.batch, options.without), renderWriteApply, exitCodeOfWriteApply);
};

const runBackup = async ({ order, ...options }: Extract<Options, { readonly command: 'backup' }>): Promise<number> => {
  const places = { workspace: absolute(options.workspace), home: absolute(options.home), store: absolute(options.store) };
  const own = { processes, pid: process.pid, program: packageJson.version, environment: process.env };
  const backups = backupFor({ ...places, ...own, logger, computerZone: computerZoneNow() });
  return answer(order.kind === 'restore' ? await backups.restore(order) : await backups.make(order), renderBackup, exitCodeOfBackup);
};

const runNewPlaces = async (options: Extract<Options, { readonly command: 'new-places' }>): Promise<number> => {
  const { home, store, yes, no } = options;
  const deps = { files, home, store, copy: storeSetupIn(options).background };
  const alone = aloneOn(home, 'new-places', 'newPlaces');
  const isAnswer = yes.length + no.length > 0;
  return answer(isAnswer ? await alone(async () => answerNewPlaces(deps, { yes, no })) : await alone(async () => showNewPlaces(deps)), renderNewPlaces, () => EXIT_DONE);
};

const runPeople = async (options: Extract<Options, { readonly command: 'people' }>): Promise<number> => {
  const people = createPeople({ files, processes, clock: createSystemClock(), logger, home: options.home, workspace: path.dirname(options.home), storeFolder: options.store });
  const alone = aloneOn(options.home, 'people', 'people');
  if (options.inputFile === '') return answer(await alone(async () => people.refresh()), renderPeople, () => EXIT_DONE);
  const input = { files, store: createOfficeStore(), logger, home: options.home, storeFolder: options.store };
  return answer(await alone(async () => applyPeopleInput(input, options.inputFile)), renderPeopleInput, () => EXIT_DONE);
};

const runWorkspace = async (options: WorkspaceOptions): Promise<number> => {
  if (options.command === 'context-file') {
    // The agent gets an absolute path, with the same separator as the other paths of the program.
    const contextFolder = path.resolve(options.contextFolder).replaceAll(path.sep, '/');
    return answer(await createContextFile({ files, logger, contextFolder })(options.thread), renderContextFile, () => EXIT_DONE);
  }
  if (options.command === 'items') {
    const items = createItems({ files, store: createOfficeStore(), clock: createSystemClock(), logger, home: options.home, storeFolder: options.store });
    const alone = createItemsAlone(aloneOn(options.home, 'items', 'items'), items);
    if (options.inputFile === '') return answer(await alone.open(), renderOpenItems, () => EXIT_DONE);
    return answer(await alone.apply(options.inputFile), renderItems, () => EXIT_DONE);
  }
  if (options.command === 'people') return runPeople(options);
  if (options.command === 'words') {
    const deps = { files, store: createOfficeStore(), clock: createSystemClock(), logger, home: options.home, storeFolder: options.store };
    const alone = aloneOn(options.home, 'words', 'words');
    if (options.inputFile === '') return answer(await alone(async () => refreshWords(deps)), renderWords, () => EXIT_DONE);
    return answer(await alone(async () => applyWordsInput(deps, options.inputFile)), renderWordsInput, () => EXIT_DONE);
  }
  if (options.command === 'new-places') return runNewPlaces(options);
  if (options.command === 'plan') {
    const places = { workspace: options.workspace, home: options.home, store: options.store };
    const plan = createPlan({
      files,
      reader: createOfficeStore(),
      clock: createSystemClock(),
      logger,
      ...places,
      version: packageJson.version,
      computerZone: computerZoneNow(),
      offPlugins: () => offPluginsIn(`${options.home}/plugins`),
      hasPlugins: () => hasPluginsIn(`${options.home}/plugins`),
      setUpCommand: await setUpCommandOf(tools, self, options),
    });
    return answer(await plan(options.collectFile, options.textFile), renderPlan, () => EXIT_DONE);
  }
  if (options.command === 'backup') return runBackup(options);
  const places = { store: options.store, workspace: options.workspace, home: options.home, marker: options.marker };
  const storePrune = createStorePrune({ files, processes, clock: createSystemClock(), logger, ...places });
  return answer(await storePrune({ mode: options.mode, days: options.days, keepFolders: options.keepFolders }), renderStorePrune, () => EXIT_DONE);
};

type CollectPlaces = Pick<Extract<Options, { readonly command: 'collect' }>, 'home' | 'workspace' | 'store' | 'marker'>;
// The collect with the check of the sign-in before it.
const signedInCollect = (
  { home, workspace, store, marker }: CollectPlaces,
  how: Pick<CollectDeps, 'isComplete' | 'isBackground' | 'waiting'>,
  { mayOpenWindow = true, isUnattended = false } = {}
): SignedInCollect => {
  // Without this, the plugins of a collect that is stopped go on, and the next collect starts them a second time beside it. The sync
  // tool and the check of the sign-in go on: the next collect waits for the one, and the other holds its own lock.
  stopFirst(processes.stopAll);
  const access = { files, processes, logger, marker, store };
  const collect = createCollect({ ...access, pluginProcesses: processes.plugins, clock: createSystemClock(), workspace, home, ...how });
  const isStoreBusy = async (): Promise<boolean> => (await busyNow(access, createSystemClock().now())) !== undefined;
  // Only the program of the package keeps this, as the job: a developer's own sign-in is not for a test.
  const userFolder = ownProgram === undefined ? undefined : userFolderOf(process.platform, process.env);
  const asked = userFolder === undefined ? undefined : createAskedBefore({ files, processes, clock: createSystemClock(), workspace, userFolder });
  return createSignedInCollect({ processes, logger, workspace, collect, isStoreBusy, mayOpenWindow, isUnattended, ...(asked !== undefined && { asked }) });
};

const runBackground = async (options: BackgroundOptions): Promise<number> => {
  const { home, store, order } = options;
  const deps = { files, processes, clock: createSystemClock(), pid: process.pid, home, store, computerZone: computerZoneNow() };
  if (order.kind !== 'tick') return answer(await createBackground({ ...deps, job, workspace: absolute(options.workspace) })(order), renderBackground, () => EXIT_DONE);
  // No plugin: only the owner's own run starts the programs of a plugin.
  const collect = async (isComplete: boolean, mayOpenWindow: boolean): ReturnType<SignedInCollect> =>
    signedInCollect(options, { isBackground: true, isComplete }, { mayOpenWindow, isUnattended: true })([]);
  const homes = async (): Promise<ReadonlyArray<string>> => {
    const folders = (await job?.folders()) ?? [];
    return folders.map((folder) => `${folder}/${NEW_HOME}`);
  };
  const tick = createBackgroundTick({ ...deps, homes, logger, alone: aloneOn(home, BACKGROUND, BACKGROUND), collect });
  return answer(await tick(), renderTick, ({ result }) => (result === 'failed' ? EXIT_STOPPED : EXIT_DONE));
};

const runWithPlugins = async (options: PluginOptions, list: PluginList, workspace: MovedWorkspace): Promise<number> => {
  if (options.command === 'check') {
    const folders = {
      memoryFolder: options.memoryFolder,
      storeFolder: options.store,
      pluginsFolder: options.pluginsFolder,
      marker: options.marker,
      home: options.home,
      oldHome: options.oldHome,
      ...workspace,
      computerZone: computerZoneNow(),
    };
    if (options.accept !== undefined) {
      const accepted = await createAcceptSizes({ files, clock: createSystemClock(), ...folders })(options.accept);
      if (!accepted.ok) return answer(accepted, String, () => EXIT_DONE);
    }
    const check = createCheckWorkspace({ files, tools, processes, logger, clock: createSystemClock(), ...folders });
    return answer(await check(list), renderReadiness, (readiness) => (readiness.ready ? EXIT_DONE : EXIT_DONE_WITH_FAILURES));
  }
  if (options.command === 'collect') {
    const { home, store, marker } = options;
    const access = { files, clock: createSystemClock(), home };
    const waiting = { ...access, folders: createBunFolderMove(), processes, logger, store, marker, pid: process.pid };
    // Inside the file writer: the file that the next steps read holds the check of the sign-in too. The plan is open before it waits,
    // so that no new background update starts.
    const how = { waiting: offPluginsOf(list.waiting), ...(options.isComplete === true && { isComplete: true }) };
    const signedIn = signedInCollect(options, how, { isUnattended: options.isUnattended === true });
    const checked = createJobCheckedCollect({ ...access, store, computerZone: computerZoneNow(), job }, createWaitingCollect(waiting, signedIn));
    const opened = createOpeningCollect(access, checked);
    const collected = options.outFile === undefined ? opened : createCollectToFile({ files, outFile: options.outFile, render: renderCollect, collect: opened });
    return answer(await collected(list.plugins), renderCollect, exitCodeOfCollect);
  }
  if (options.command === 'tidy') {
    const tidy = createTidy({ files, clock: createSystemClock(), logger, home: options.home });
    return answer(await tidy(list.plugins, { deleteArchives: options.deleteArchives }), renderTidy, () => EXIT_DONE);
  }
  return answer({ ok: true, value: list }, renderPlugins, () => EXIT_DONE);
};

// A workspace with the folder name from before the first release gets the new name before a command reads it.
const workspaceNow = (): string => workspaceOf(process.argv.slice(2), process.cwd());
const moveWorkspace = async (): Promise<Result<MovedWorkspace, StepError>> => {
  const workspace = workspaceNow();
  const move = createMoveWorkspace({
    files,
    folders: createBunFolderMove(),
    processes,
    clock: createSystemClock(),
    logger,
    workspace,
    fullPath: path.resolve(workspace),
    pid: process.pid,
  });
  return move();
};

type NoWorkspace = Extract<Options, { readonly command: 'version' | 'paths' | 'update' | 'background-job' }>;
type InWorkspace = Exclude<Options, NoWorkspace>;

const NO_WORKSPACE: ReadonlySet<string> = new Set(['version', 'paths', 'update', JOB]);
const hasNoWorkspace = (options: Options): options is NoWorkspace => NO_WORKSPACE.has(options.command);

const runInWorkspace = async (chosen: InWorkspace, workspace: MovedWorkspace): Promise<number> => {
  if (isOwn(chosen)) return runOwn(chosen);
  if (isStep(chosen)) return runStep(chosen);
  if (isWorkspace(chosen)) return runWorkspace(chosen);
  if (isWrite(chosen)) return runWrite(chosen);
  if (chosen.command === 'background') return runBackground(chosen);
  const list = await listPluginsOf(chosen.pluginsFolder)();
  return list.ok ? runWithPlugins(chosen, list.value, workspace) : answer(list, renderPlugins, () => EXIT_DONE);
};

// With both folders there, an answer from one of them can miss half of the data: only `check` runs, and it names them.
const runAfterMove = async (chosen: InWorkspace): Promise<number> => {
  const moved = await moveWorkspace();
  if (!moved.ok) return answer(moved, String, () => EXIT_STOPPED);
  const settled = await settleIn({ processes, pid: process.pid, logger, home: `${workspaceNow()}/${NEW_HOME}` });
  if (!settled.ok) return answer(settled, String, () => EXIT_STOPPED);
  const { leftBehind } = moved.value;
  if (leftBehind === null || chosen.command === 'check') return runInWorkspace(chosen, moved.value);
  print(`failed at moveWorkspace: ${leftBehind} is there beside ${NEW_HOME}. Only check runs until the owner compared the two folders and moved one of them out of the workspace.`);
  return EXIT_STOPPED;
};

const run = async (): Promise<number> => {
  const options = parseOptions(process.argv.slice(2), process.cwd());
  if (!options.ok) {
    print(options.error.message);
    return EXIT_BAD_OPTIONS;
  }
  const chosen = options.value;
  return hasNoWorkspace(chosen) ? runOwn(chosen) : runAfterMove(chosen);
};

try {
  process.exitCode = await run();
} catch (error) {
  print(`crashed (unexpected): ${formatError(error)}`);
  process.exitCode = EXIT_STOPPED;
}
