import type { Plugin } from '../domain/plugin.ts';
import { pluginNameUnsafe } from '../domain/plugin.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import type { TickSummary } from '../use-cases/background-tick.ts';
import { createBackgroundTick } from '../use-cases/background-tick.ts';
import { createChanges } from '../use-cases/changes.ts';
import type { CollectSummary } from '../use-cases/collect.ts';
import { createCollect } from '../use-cases/collect.ts';
import { createDone } from '../use-cases/done.ts';
import { createClosingDone, createOpeningCollect, isPlanMade } from '../use-cases/open-plan.ts';
import type { Files } from '../use-cases/ports/files.ts';
import type { ProcessRun } from '../use-cases/ports/processes.ts';
import type { StepError } from '../use-cases/ports/step-error.ts';
import { createLoggerFake } from './logger-fake.ts';
import { createProcessesFake } from './processes-fake.ts';
import { createTimedDisk } from './timed-disk.ts';

// A workspace and a small Microsoft 365, to play what a background update does to the news of the plan. The sync tool is a
// fake that writes as the real one: each note beside its place and then into it, its lock, its change file and its last run.

const [WORK, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [COLLECT, INDEX, LOCK] = [`${HOME}/collect.json`, `${STORE}/Mailbox/_meta/messages.jsonl`, `${STORE}/.sync.lock`];
const SYNC_PID = 77;
const MS_IN_DAY = 86_400_000;
const PRUNE_DAYS = 30;

export type Kind = 'mailbox' | 'calendar' | 'chats' | 'site' | 'team';
const FOLDERS: Readonly<Record<Exclude<Kind, 'mailbox'>, string>> = { calendar: 'Calendar', chats: 'Chats', site: 'SharePoint sites/Contoso', team: 'Teams/Northwind' };

// An item at Microsoft. `version` counts its edits, `place` its moves.
export type Item = { readonly id: string; readonly kind: Kind; readonly bornAt: number; version: number; place: number; isGone: boolean };

export type Hooks = { readonly whilePluginRuns?: () => Promise<void>; readonly afterCollect?: () => Promise<void>; readonly afterChanges?: () => Promise<void> };
export type Planned = { readonly collected: CollectSummary; readonly news: ReadonlyArray<string>; readonly isClosed: boolean };

export type NewsWorld = {
  readonly come: (kind: Kind, ageDays?: number) => Item;
  readonly edit: (item: Item) => void;
  readonly move: (item: Item) => void;
  readonly remove: (item: Item) => void;
  readonly wait: (minutes: number) => void;
  // A background update, small or complete. It steps aside while a plan is open. False: it did.
  readonly tick: (isSmall: boolean) => Promise<boolean>;
  // The same, with no look at the open plan: an update that somebody started by hand.
  readonly update: (isSmall: boolean) => Promise<void>;
  // One start of the real background update, which decides by itself.
  readonly start: () => Promise<TickSummary>;
  // A complete update that is in the middle of the write of its next note. The answer puts the note in its place and ends it.
  readonly halfUpdate: () => Promise<() => Promise<void>>;
  readonly plan: (hooks?: Hooks, isComplete?: boolean) => Promise<Planned>;
  // The next updates of the plans end with this code, before they read anything.
  readonly failNext: (exitCode: number) => void;
  readonly items: ReadonlyArray<Item>;
  // Each item of the copy, and each file of the plugin, whose last state no closed plan told.
  readonly untold: () => ReadonlyArray<string>;
  // How often a closed plan told a state that an earlier one had told.
  readonly repeated: () => number;
  // The arguments of each update, in order.
  readonly updates: ReadonlyArray<string>;
  readonly files: Files;
  readonly now: () => number;
};

const textOf = (id: string, version: number): string => `# ${id}\n\nversion ${version}\n`;
const valueOf = <T>(result: Result<T, StepError>): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
};
const plugin: Plugin = { name: pluginNameUnsafe('tickets'), kind: 'script', rules: '', run: 'bun tickets.ts', output: 'tickets' };

export const createNewsWorld = async (options: { readonly hasPrune?: boolean } = {}): Promise<NewsWorld> => {
  type Told = { readonly version?: number; readonly place?: number; readonly isGone?: boolean };
  type Copied = { readonly version: number; readonly place: number };
  const time = { now: Date.parse('2026-12-07T08:00:00.000Z') };
  const items: Item[] = [];
  const copy = new Map<string, Copied>();
  const told = new Map<string, Told>();
  const updates: string[] = [];
  const state = { repeated: 0, failWith: undefined as number | undefined, isHeld: false, tickets: 0 };
  const clock = {
    now: () => {
      time.now += 1;
      return new Date(time.now);
    },
  };
  const { disk, put, files, store } = createTimedDisk(clock);

  const pathOf = (kind: Exclude<Kind, 'mailbox'>, id: string, place: number): string => `${STORE}/${FOLDERS[kind]}/${place}/${id}.md`;
  const mailOf = ({ id, bornAt }: Item, { version, place }: Copied): string => {
    const mail = { key: id, utc: new Date(bornAt).toISOString(), direction: 'received', from: 'Kim Lee', subject: id, folder: `Folder ${place}`, flag: `flag ${version}` };
    const rest = { categories: [], importance: 'normal', note: `Mailbox/threads/${id}.md`, to: [], position: '1/1' };
    return `${JSON.stringify({ ...mail, ...rest })}\n`;
  };
  const writeIndex = (): void => {
    const lines = items.flatMap((item) => {
      const kept = item.kind === 'mailbox' ? copy.get(item.id) : undefined;
      return kept === undefined ? [] : mailOf(item, kept);
    });
    put(INDEX, lines.join(''));
  };

  // What the copy holds of an item now, as the real tool leaves it. A move is a rename, which keeps the time of the file.
  const bring = (item: Item, rows: string[]): void => {
    const { id, kind, version, place, isGone } = item;
    const kept = copy.get(id);
    if (isGone) copy.delete(id);
    else copy.set(id, { version, place });
    if (kind === 'mailbox') return writeIndex();
    const old = kept === undefined ? undefined : disk.get(pathOf(kind, id, kept.place));
    if (kept !== undefined) disk.delete(pathOf(kind, id, kept.place));
    if (isGone) return;
    const path = pathOf(kind, id, place);
    if (old !== undefined && kept?.version === version) disk.set(path, old);
    else put(path, textOf(id, version));
    rows.push(JSON.stringify({ path: path.slice(STORE.length + 1), kind: kept === undefined ? 'added' : 'changed', when: new Date(time.now).toISOString() }));
  };
  const pruned = new Map<string, number>();
  const isBehind = (item: Item): boolean => {
    const kept = copy.get(item.id);
    if (kept === undefined) return !item.isGone && pruned.get(item.id) !== item.version;
    return item.isGone || kept.version !== item.version || kept.place !== item.place;
  };
  const isSmallKind = ({ kind }: Item): boolean => kind !== 'site' && kind !== 'team';

  const hold = (): string => {
    const started = clock.now().toISOString();
    put(LOCK, JSON.stringify({ pid: SYNC_PID, started }));
    state.isHeld = true;
    return started;
  };
  const finish = (started: string, isSmall: boolean, rows: ReadonlyArray<string>): void => {
    if (rows.length > 0) put(`${STORE}/_runs/${started.replaceAll(':', '-')}/changes.jsonl`, `${rows.join('\n')}\n`);
    const last = JSON.parse(disk.get(`${STORE}/.last-update.json`)?.text ?? '{}') as Readonly<Record<string, string>>;
    put(`${STORE}/.last-update.json`, JSON.stringify({ ...last, ...(!isSmall && { at: started }), last_run: started }));
    disk.delete(LOCK);
    state.isHeld = false;
  };
  const update = async (isSmall: boolean): Promise<void> => {
    const [started, rows] = [hold(), [] as string[]];
    for (const item of items) if (isBehind(item) && (!isSmall || isSmallKind(item))) bring(item, rows);
    time.now += isSmall ? 20_000 : 120_000;
    finish(started, isSmall, rows);
  };
  const halfUpdate = async (): Promise<() => Promise<void>> => {
    const [started, rows] = [hold(), [] as string[]];
    const next = items.find((item) => isBehind(item) && item.kind !== 'mailbox');
    if (next === undefined) throw new Error('no note to write');
    const beside = clock.now().getTime();
    time.now += 500;
    return async () => {
      bring(next, rows);
      const { kind, id, version, place } = next;
      if (kind !== 'mailbox') put(pathOf(kind, id, place), textOf(id, version), beside);
      finish(started, false, rows);
    };
  };
  const prune = (): void => {
    const limit = time.now - PRUNE_DAYS * MS_IN_DAY;
    for (const item of items) {
      const kept = copy.get(item.id);
      if (kept === undefined || item.bornAt >= limit) continue;
      copy.delete(item.id);
      pruned.set(item.id, kept.version);
      if (item.kind !== 'mailbox') disk.delete(pathOf(item.kind, item.id, kept.place));
    }
    writeIndex();
  };

  const hooks: { now: Hooks } = { now: {} };
  const start = async (command: ReadonlyArray<string>): Promise<ProcessRun> => {
    if (command[0] === 'bun') {
      state.tickets += 1;
      put(`${WORK}/tickets/${state.tickets}.md`, 'A ticket.');
      await hooks.now.whilePluginRuns?.();
      return { exitCode: 0, output: '' };
    }
    if (command[1] === 'prune') prune();
    if (command[1] !== 'update') return { exitCode: 0, output: '' };
    updates.push(command.slice(4).join(' '));
    if (state.isHeld) return { exitCode: 4, output: 'held' };
    const exitCode = state.failWith ?? 0;
    if (exitCode === 0) await update(command.includes('--only'));
    return { exitCode, output: '' };
  };
  const processes = {
    ...createProcessesFake(),
    run: async (command: ReadonlyArray<string>) => ok(await start(command)),
    isRunning: (pid: number) => state.isHeld && pid === SYNC_PID,
  };

  const access = { files, clock, logger: createLoggerFake(), home: HOME, workspace: WORK };
  const marker = `${HOME}/store-sync.json`;
  const opening = { files, clock, home: HOME };
  const changesOf = createChanges({ ...access, store, storeFolder: STORE, plugins: [plugin], accounted: [], marker });
  const done = createClosingDone(opening, createDone({ ...access, storeFolder: STORE, plugins: [], agentPlugins: [] }));

  // What the changes of a run say of each item, as the owner reads it.
  const heardOf = ({ source, kind, key = '', path }: Readonly<Record<string, string | undefined>>): readonly [string, Told] => {
    if (source === 'plugin') return [`ticket ${path}`, { version: 0 }];
    if (source === 'mail') return [key, kind === 'removed' ? { isGone: true } : { ...copy.get(key) }];
    const [, id = '', version] = /^# (.*)\n\nversion (\d+)/.exec(disk.get(`${STORE}/${path}`)?.text ?? '') ?? [];
    return [id, { version: Number(version) }];
  };
  const heardIn = (text: string): ReadonlyArray<readonly [string, Told]> => text.split('\n').flatMap((line) => (line === '' ? [] : [heardOf(JSON.parse(line))]));
  const hear = (heard: ReadonlyArray<readonly [string, Told]>): void => {
    for (const [id, what] of heard) {
      if (JSON.stringify(told.get(id)) === JSON.stringify(what)) state.repeated += 1;
      told.set(id, what);
    }
  };

  const plan = async (with_: Hooks = {}, isComplete = false): Promise<Planned> => {
    hooks.now = with_;
    // Two runs never start in one second: the run folder has the second in its name.
    time.now += 1000;
    const collect = createOpeningCollect(opening, createCollect({ ...access, processes, store: STORE, marker, isComplete }));
    const collected = await collect([plugin]);
    const summary = valueOf(collected);
    put(COLLECT, JSON.stringify(summary));
    await with_.afterCollect?.();
    const { changesFile } = valueOf(await changesOf(COLLECT));
    const heard = heardIn(disk.get(changesFile)?.text ?? '');
    // Each plan writes the move list of its run.
    put(changesFile.replace('changes.jsonl', 'moves.json'), '[]');
    await with_.afterChanges?.();
    const closed = await done(COLLECT);
    const isClosed = closed.ok && closed.value.moved;
    if (isClosed) hear(heard);
    return { collected: summary, news: heard.map(([id]) => id), isClosed };
  };

  // A mail that left the copy is told only when a plan told the mail, and never when the size limit took it.
  const isLeavingTold = ({ id, kind }: Item): boolean => kind !== 'mailbox' || pruned.has(id) || (told.get(id)?.isGone ?? !told.has(id));
  const isTold = (item: Item): boolean => {
    const [kept, heard] = [copy.get(item.id), told.get(item.id)];
    if (kept === undefined) return isLeavingTold(item);
    return heard?.version === kept.version && (item.kind !== 'mailbox' || heard.place === kept.place);
  };

  put(
    `${HOME}/background.json`,
    JSON.stringify({ isOn: true, since: new Date(time.now).toISOString(), days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], from: '00:00', to: '23:59' })
  );
  const signIn = { status: 'ok', renewed: false, endsAt: null } as const;
  const tickNow = createBackgroundTick({
    ...access,
    store: STORE,
    computerZone: 'UTC',
    alone: async (work) => work(),
    collect: async (isComplete) => {
      const collected = await createCollect({ ...access, processes, store: STORE, marker, isComplete, isBackground: true })([]);
      return ok({ ...valueOf(collected), signIn });
    },
  });

  const world: NewsWorld = {
    come: (kind, ageDays = 0) => {
      const item: Item = { id: `${kind}-${items.length + 1}`, kind, bornAt: time.now - ageDays * MS_IN_DAY, version: 0, place: 0, isGone: false };
      items.push(item);
      return item;
    },
    edit: (item) => {
      item.version += 1;
    },
    move: (item) => {
      item.place += 1;
    },
    remove: (item) => {
      item.isGone = true;
    },
    wait: (minutes) => {
      time.now += minutes * 60_000;
    },
    tick: async (isSmall) => {
      if (state.isHeld || (await isPlanMade(opening))) return false;
      await update(isSmall);
      return true;
    },
    start: async () => valueOf(await tickNow()),
    update,
    halfUpdate,
    plan,
    failNext: (exitCode) => {
      state.failWith = exitCode;
    },
    items,
    untold: () => [
      ...items.flatMap((item) => (isTold(item) ? [] : item.id)),
      // The first ticket is of the baseline.
      ...Array.from({ length: state.tickets - 1 }, (_, at) => `ticket ${at + 2}.md`).filter((ticket) => !told.has(ticket)),
    ],
    repeated: () => state.repeated,
    updates,
    files,
    now: () => time.now,
  };

  if (options.hasPrune === true) put(`${HOME}/store-prune.json`, JSON.stringify({ days: PRUNE_DAYS }));
  // The first run: everything that is there is the baseline, and counts as told.
  for (const kind of ['mailbox', 'calendar', 'chats', 'site', 'team'] as const) world.come(kind);
  await update(false);
  await plan();
  for (const [id, kept] of copy) told.set(id, kept);
  return world;
};
