import { askedSourcesOf, hasOwnName, setupRoundsOf } from '../domain/asked-source.ts';
import { keepRunsFlags } from '../domain/problem-file.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { StoreSync, SyncEnd } from '../domain/store-sync.ts';
import { SYNC_LIMIT_MS, windowFlags } from '../domain/store-sync.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { Processes } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';
import type { Store } from './ports/store.ts';
import type { AskedRun, NotCopied } from './first-copy.ts';
import { carryAsked, firstCopyNow, notCopiedOf, settleAsked } from './first-copy.ts';
import type { Holder } from './store-busy.ts';
import { askedEndOf, HELD_AGAIN, HELD_EXIT, HELD_REASON, readBusySync } from './store-busy.ts';
import { earlierNow, readSyncRecord, writeStoreSync } from './store-sync.ts';
import { isStoreSetUp } from './store-set-up.ts';
import { asksOlderDays, keepSetUp } from './set-up-again.ts';
import { keepGiven, namesAllLists } from './all-todo-lists.ts';
import { windowInLimit } from '../domain/store-prune.ts';
import { readPruneSetting } from './read-prune-setting.ts';
import type { StoreZone } from './store-zone.ts';
import { storeZone } from './store-zone.ts';

const MS_IN_SECOND = 1000;
// 0: done. 3: done, and some items failed (ask-marcel-office-sync tries them again in the next update).
const DONE: ReadonlySet<number> = new Set([0, 3]);
// The command line was refused: the output is the reason, and then the help text.
const MISUSE_EXIT = 2;
const FAILED_EXIT = 1;

// How far back the store reaches, for all its sources (the chats too). ask-marcel-office-sync keeps it for every later update:
// a first day (`--since <day|all>`), or a count of days before the day of each run (`--since-days <n>`).
export type StoreWindow = { readonly since: string } | { readonly sinceDays: number };

export type StoreSetupSummary = StoreWindow &
  StoreZone['said'] & {
    readonly ok: boolean;
    readonly startedAt: string;
    readonly seconds: number;
    readonly sources: ReadonlyArray<string>;
    // The last line of ask-marcel-office-sync, or the reason that it did not start or end. Of more runs, the one of the first that
    // failed.
    readonly lastLine: string;
    // The sources that are not in the store yet, each with its reason in plain words. Only when there are some: the next runs
    // bring them.
    readonly notCopied?: ReadonlyArray<NotCopied>;
  };

// What `store-setup --background` gives at once: the process of the sync and its record.
export type BackgroundSummary = StoreWindow &
  StoreZone['said'] & {
    readonly background: true;
    readonly pid: number;
    readonly startedAt: string;
    readonly sources: ReadonlyArray<string>;
    readonly marker: string;
  };

export type StoreSetupDeps = {
  readonly processes: Processes;
  readonly files: Files;
  readonly reader: Store;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly store: string;
  readonly workspace: string;
  // The record of the last sync, `.marcel/store-sync.json`.
  readonly marker: string;
  // The `.marcel` folder: the size limit of the store (`store-prune.json`).
  readonly home: string;
  // This process, and the command that starts this program again.
  readonly pid: number;
  readonly self: ReadonlyArray<string>;
};

// `sources` are ask-marcel-office-sync source flags, checked by the command line: `--mailbox`, `--team <name>`, `--sites all`, `--chats all`.
// `wait` runs the sync and waits for its end. `background` starts it in a new process of this program and returns at
// once. `child` is that process: it runs the sync and writes its end into the record that `background` wrote.
export type StoreSetup = {
  readonly wait: (window: StoreWindow, sources: ReadonlyArray<string>) => Promise<Result<StoreSetupSummary, StepError>>;
  readonly background: (window: StoreWindow, sources: ReadonlyArray<string>) => Promise<Result<BackgroundSummary, StepError>>;
  readonly child: (window: StoreWindow, sources: ReadonlyArray<string>, startedAt: string) => Promise<Result<StoreSetupSummary, StepError>>;
};

const refusal = (held: Holder): Result<never, StepError> =>
  err({
    step: 'store-setup',
    cause: 'sync-running',
    message: `a store sync runs since ${held.since} (process ${held.pid}): wait for its end (check gives storeSync), then run store-setup again`,
  });

// The next run asks for the sources by itself (`first-copy.ts`), but with the first day that the store has. So for an earlier
// first day, and for a store that no run can update yet, somebody must start the set-up again.
const heldLine = async (deps: StoreSetupDeps, window: StoreWindow, at: Date): Promise<string> =>
  (await isStoreSetUp(deps.files, deps.store)) && !(await asksOlderDays(deps, window, at)) ? HELD_REASON : HELD_AGAIN;

type Ran = Awaited<ReturnType<Processes['run']>>;

const lastLineOfRun = async (deps: StoreSetupDeps, window: StoreWindow, at: Date, run: Ran): Promise<string> => {
  if (!run.ok) return run.error.message;
  const { exitCode, output } = run.value;
  if (exitCode === HELD_EXIT) return heldLine(deps, window, at);
  return (
    output
      .trim()
      .split('\n')
      .at(exitCode === MISUSE_EXIT ? 0 : -1) ?? ''
  );
};

// One run of the sync tool, with the sources that it asked for.
type Round = { readonly flags: ReadonlyArray<string>; readonly run: Ran; readonly ended: Date };
type Rounds = readonly [Round, ...ReadonlyArray<Round>];

const exitOf = (run: Ran): number | null => (run.ok ? run.value.exitCode : null);
const isDone = ({ run }: Round): boolean => run.ok && DONE.has(run.value.exitCode);
// The program does not start, the time is over or another sync has the store: a further run would end in the same way.
const isLastRound = ({ run }: Round): boolean => !run.ok || run.value.exitCode === HELD_EXIT;

// The run that the summary and the record tell about: the first one that failed, else the first one that left something behind.
const toldOf = (rounds: Rounds): Round => rounds.find((round) => !isDone(round)) ?? rounds.find(({ run }) => exitOf(run) !== 0) ?? rounds.at(-1) ?? rounds[0];

// The runs of the set-up one after the other, inside one limit of time.
const runRounds = async (deps: StoreSetupDeps, base: ReadonlyArray<string>, sources: ReadonlyArray<string>, started: Date): Promise<Rounds> => {
  const roundOf = async (flags: ReadonlyArray<string>, from: Date): Promise<Round> => {
    const timeoutMs = Math.max(1, SYNC_LIMIT_MS - (from.getTime() - started.getTime()));
    const run = await deps.processes.run([...base, ...flags], { cwd: deps.workspace, timeoutMs });
    const round = { flags, run, ended: deps.clock.now() };
    // The sync keeps the choice of every To Do list in its settings, so no later collect gives it again.
    if (isDone(round) && namesAllLists(flags)) await keepGiven(deps);
    return round;
  };
  const [first, ...further] = setupRoundsOf(sources);
  let last = await roundOf(first, started);
  const rounds: [Round, ...Round[]] = [last];
  for (const flags of further) {
    if (isLastRound(last)) break;
    last = await roundOf(flags, last.ended);
    rounds.push(last);
  }
  return rounds;
};

// The last line of a run that ran and failed. Of a command line that it refused, no line is about a source.
const failureOf = (round: Round | undefined): Pick<AskedRun, 'failure'> =>
  round?.run.ok === true && round.run.value.exitCode === FAILED_EXIT ? { failure: round.run.value.output.trim().split('\n').at(-1) ?? '' } : {};

// Did the window and every source with no name of its own come, although a run failed? The first run has these sources. With only names,
// one run that is done brought the window.
const hasCopied = (rounds: Rounds): boolean => {
  const [first] = rounds;
  return askedSourcesOf(first.flags).some((source) => hasOwnName(source)) ? rounds.some((round) => isDone(round)) : isDone(first);
};

const askedEndAt = (round: Round | undefined): AskedRun['end'] => (round === undefined ? 'refused' : askedEndOf(round.run, DONE));

// `isHeld`: the store refused the first run, so this set-up did nothing.
type Synced = { readonly summary: StoreSetupSummary; readonly end: SyncEnd; readonly asked: ReadonlyArray<AskedRun>; readonly isHeld: boolean };

const runOfficeSync = async (deps: StoreSetupDeps, window: StoreWindow, sources: ReadonlyArray<string>, started: Date): Promise<Synced> => {
  const zone = await storeZone(deps, started);
  const base = ['ask-marcel-office-sync', '--out', deps.store, ...keepRunsFlags, ...windowFlags(window), ...zone.flags, '--yes'];
  const rounds = await runRounds(deps, base, sources, started);
  const told = toldOf(rounds);
  const { ended } = rounds.at(-1) ?? told;
  const done = isDone(told);
  const lastLine = await lastLineOfRun(deps, window, started, told.run);
  deps.logger.info('store.setup', { ok: done, sources: sources.length });
  const seconds = Math.round((ended.getTime() - started.getTime()) / MS_IN_SECOND);
  return {
    summary: { ok: done, startedAt: started.toISOString(), seconds, ...window, sources, lastLine, ...zone.said },
    end: { endedAt: ended.toISOString(), ok: done, exitCode: exitOf(told.run), lastLine, ...(!done && hasCopied(rounds) && { hasCopied: true }) },
    // The sync tool did not hear of a name whose run did not come any more.
    asked: setupRoundsOf(sources).map((flags, at) => ({ flags, end: askedEndAt(rounds[at]), ...failureOf(rounds[at]) })),
    isHeld: exitOf(rounds[0].run) === HELD_EXIT,
  };
};

// `before`: the record that the new one replaced.
type Started = { readonly sync: StoreSync; readonly before: StoreSync | undefined };

// After the record has the end of the sync: the summary with what the first copy still misses.
const settled = async (deps: StoreSetupDeps, { summary, asked }: Synced, startedAt: string): Promise<StoreSetupSummary> => {
  await settleAsked(deps, { runs: asked, startedAt });
  const copy = await firstCopyNow(deps, undefined);
  const missing = notCopiedOf(copy.missing);
  return missing.length === 0 ? summary : { ...summary, notCopied: missing };
};

// The record of a new sync, after the refusal of a second one. It names `pid` while the sync runs.
const startRecord = async (deps: StoreSetupDeps, window: StoreWindow, sources: ReadonlyArray<string>, background: boolean): Promise<Result<Started, StepError>> => {
  const now = deps.clock.now();
  const { read: previous, held } = await readBusySync(deps, now);
  if (held !== undefined) {
    await keepSetUp(deps, { window, startedAt: now.toISOString(), sources });
    return refusal(held);
  }
  const earlier = await earlierNow({ files: deps.files, reader: deps.reader, store: deps.store, now }, previous);
  const sync: StoreSync = { pid: deps.pid, startedAt: now.toISOString(), window, sources, background, earlier, end: null };
  await carryAsked(deps, previous?.sync);
  await keepSetUp(deps, sync);
  const written = await writeStoreSync(deps, sync);
  return written.ok ? ok({ sync, before: previous?.sync }) : written;
};

const wait = async (deps: StoreSetupDeps, window: StoreWindow, sources: ReadonlyArray<string>): Promise<Result<StoreSetupSummary, StepError>> => {
  const started = await startRecord(deps, window, sources, false);
  if (!started.ok) return started;
  const { sync, before } = started.value;
  const synced = await runOfficeSync(deps, window, sources, new Date(sync.startedAt));
  const { end, isHeld } = synced;
  // A sync that the store refused did nothing: the record of the sync before it stays.
  const written = await writeStoreSync(deps, before !== undefined && isHeld ? before : { ...sync, end });
  if (!written.ok) deps.logger.warn('store-sync.unkept', { cause: written.error.cause });
  return ok(await settled(deps, synced, sync.startedAt));
};

const background = async (deps: StoreSetupDeps, window: StoreWindow, sources: ReadonlyArray<string>): Promise<Result<BackgroundSummary, StepError>> => {
  const started = await startRecord(deps, window, sources, true);
  if (!started.ok) return started;
  const { sync } = started.value;
  const { startedAt } = sync;
  const child = [...deps.self, 'store-setup', '--workspace', deps.workspace, '--store', deps.store, ...windowFlags(window), ...sources, '--sync-child', startedAt];
  // For the line of the output. The child reads the zone again and can change the store at once, so this comes first.
  const { said } = await storeZone(deps, new Date(startedAt));
  const pid = deps.processes.start(child, { cwd: deps.workspace });
  if (!pid.ok) {
    await writeStoreSync(deps, { ...sync, end: { endedAt: deps.clock.now().toISOString(), ok: false, exitCode: null, lastLine: pid.error.message } });
    // No sync heard of the sources, so the next `collect` asks for them.
    await settleAsked(deps, { runs: setupRoundsOf(sources).map((flags) => ({ flags, end: 'refused' })), startedAt });
    return err({ step: 'startSync', cause: pid.error.kind, message: pid.error.message });
  }
  const written = await writeStoreSync(deps, { ...sync, pid: pid.value });
  return written.ok ? ok({ background: true, pid: pid.value, startedAt, ...window, sources, marker: deps.marker, ...said }) : written;
};

// The end goes into the record of this sync only: a record of a later sync stays as it is.
const child = async (deps: StoreSetupDeps, window: StoreWindow, sources: ReadonlyArray<string>, startedAt: string): Promise<Result<StoreSetupSummary, StepError>> => {
  const synced = await runOfficeSync(deps, window, sources, deps.clock.now());
  const recorded = await readSyncRecord(deps);
  if (recorded !== undefined && recorded.startedAt !== startedAt) {
    deps.logger.warn('store-sync.replaced', { startedAt });
    return ok(synced.summary);
  }
  const sync: StoreSync = recorded ?? { pid: deps.pid, startedAt, window, sources, background: true, earlier: null, end: null };
  const written = await writeStoreSync(deps, { ...sync, pid: deps.pid, end: synced.end });
  const summary = await settled(deps, synced, startedAt);
  return written.ok ? ok(summary) : written;
};

// With a size limit, the window of the sync stays inside it. A setting that cannot be read stops the setup.
const inLimit = async (deps: StoreSetupDeps, window: StoreWindow): Promise<Result<StoreWindow, StepError>> => {
  const setting = await readPruneSetting(deps.files, deps.home);
  if (!setting.ok) return setting;
  return ok(setting.value === undefined ? window : windowInLimit(window, setting.value, deps.clock.now()));
};

export const createStoreSetup = (deps: StoreSetupDeps): StoreSetup => ({
  wait: async (window, sources) => {
    const limited = await inLimit(deps, window);
    return limited.ok ? wait(deps, limited.value, sources) : limited;
  },
  background: async (window, sources) => {
    const limited = await inLimit(deps, window);
    return limited.ok ? background(deps, limited.value, sources) : limited;
  },
  child: async (window, sources, startedAt) => child(deps, window, sources, startedAt),
});
