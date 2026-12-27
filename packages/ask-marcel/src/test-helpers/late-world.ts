import type { IndexedMessage } from '../domain/message-index.ts';
import { err, ok } from '../domain/result.ts';
import type { ChangesSummary } from '../use-cases/changes.ts';
import { createChanges } from '../use-cases/changes.ts';
import { createCollect } from '../use-cases/collect.ts';
import { createDone } from '../use-cases/done.ts';
import type { Files, FolderEntry } from '../use-cases/ports/files.ts';
import type { Store, StoreFile } from '../use-cases/ports/store.ts';
import { createFilesFake } from './files-fake.ts';
import type { FilesFake } from './files-fake.ts';
import { createLoggerFake } from './logger-fake.ts';
import { createProcessesFake } from './processes-fake.ts';

// A workspace over several days, whose store is a small disk: each update of the sync tool writes its notes and its change
// file there, and the folders are the ones of these files.
export const HOME = 'work/.marcel';
export const STORE = `${HOME}/store`;
export const LATE = `${HOME}/late-sources.json`;
const [COLLECT, MARKER, INDEX] = [`${HOME}/collect.json`, `${HOME}/store-sync.json`, 'Mailbox/_meta/messages.jsonl'];

export const chosenOf = (sources: ReadonlyArray<object>, asked: ReadonlyArray<object> = []): string => JSON.stringify({ version: 1, sources, asked });

// A note that an update wrote. `row`: the kind and the time that the change file gives. Null: it names the note not at all.
export type Written = { readonly path: string; readonly text?: string; readonly row: { readonly kind?: string; readonly when?: string | null } | null };
export type Update = {
  // The list of the sync tool after the update. Null: it has none. Undefined: as before.
  readonly chosen?: string | null;
  readonly notes?: ReadonlyArray<Written>;
  readonly mails?: ReadonlyArray<IndexedMessage>;
  // The change file of the update is gone.
  readonly isRunLost?: boolean;
};
export type Ran = { readonly summary: ChangesSummary; readonly changes: ReadonlyArray<Shown>; readonly paths: ReadonlyArray<string>; readonly digest: string };
export type Shown = { readonly path?: string; readonly key?: string; readonly maybeOlder?: true };

export type LateWorld = {
  readonly files: FilesFake;
  // One update of the store, with no run of the skill (a set-up in the background).
  readonly sync: (at: string, update: Update) => Promise<void>;
  // One run of the skill: collect (with the update), changes, and done when it is closed.
  readonly run: (day: string, update?: Update, isClosed?: boolean) => Promise<Ran>;
  readonly late: () => ReadonlyArray<{ readonly folder: string; readonly since: string; readonly folders: Readonly<Record<string, string | null>> }>;
  // A folder that cannot be listed from now on, or can be again.
  readonly lock: (folder: string | undefined) => void;
  // The files that another program holds from now on: they are there, and cannot be read. Full paths.
  readonly hold: (paths: ReadonlyArray<string>) => void;
};

const linesOf = (text = ''): ReadonlyArray<string> => text.split('\n').filter((line) => line !== '');

export const createLateWorld = (texts: Readonly<Record<string, string>> = {}): LateWorld => {
  const fake = createFilesFake({ texts, missing: ['work/.auto-chef'] });
  const disk = new Map<string, StoreFile & { readonly text: string }>();
  const state: { mails: ReadonlyArray<IndexedMessage> | undefined; locked: string | undefined } = { mails: undefined, locked: undefined };
  const held = new Set<string>();
  const put = (path: string, text: string, modifiedAt: string): void => {
    disk.set(path, { path, text, modifiedAt });
  };
  const storeFiles = (): ReadonlyArray<StoreFile> =>
    disk
      .values()
      .map(({ path, modifiedAt }) => ({ path, modifiedAt }))
      .toArray();

  const entriesOf = (folder: string): ReadonlyArray<FolderEntry> => {
    const start = folder === STORE ? '' : `${folder.slice(STORE.length + 1)}/`;
    const below = disk
      .keys()
      .filter((path) => path.startsWith(start))
      .map((path) => path.slice(start.length))
      .toArray();
    const names = Map.groupBy(below, (path) => path.split('/', 1)[0] ?? '');
    return [...names].map(([name, paths]) => ({ name, isFolder: paths.some((path) => path !== name), modifiedAt: '2026-12-01T00:00:00.000Z' }));
  };
  const files: Files = {
    ...fake,
    listEntries: async (folder) => {
      if (folder === state.locked) return err({ kind: 'read-failed', path: folder, message: 'locked' });
      const entries = entriesOf(folder);
      return entries.length === 0 ? err({ kind: 'not-found', path: folder, message: 'not there' }) : ok(entries);
    },
    exists: async (path) => (path === `${STORE}/${INDEX}` ? ok(state.mails !== undefined) : fake.exists(path)),
    readText: async (path) => {
      if (held.has(path)) return err({ kind: 'read-failed', path, message: 'another program holds it' });
      const note = path.startsWith(`${STORE}/`) ? disk.get(path.slice(STORE.length + 1)) : undefined;
      return note === undefined ? fake.readText(path) : ok(note.text);
    },
  };
  const store: Store = {
    readMessageIndex: async (path) => {
      if (path === `${STORE}/${INDEX}`) return state.mails === undefined ? err({ kind: 'not-found', path, message: 'no index' }) : ok({ messages: state.mails, badLines: 0 });
      return ok({ messages: linesOf(fake.written[path]).map((line): IndexedMessage => JSON.parse(line)), badLines: 0 });
    },
    listFiles: async (folder) => {
      const start = folder === STORE ? '' : `${folder.slice(STORE.length + 1)}/`;
      return ok(storeFiles().flatMap((file) => (file.path.startsWith(start) ? { ...file, path: file.path.slice(start.length) } : [])));
    },
    readMessageText: async (path) => err({ kind: 'not-found', path, message: 'no message' }),
  };

  const sync = async (at: string, { chosen, notes = [], mails, isRunLost = false }: Update): Promise<void> => {
    if (typeof chosen === 'string') put('.chosen-sources.json', chosen, at);
    if (chosen === null) disk.delete('.chosen-sources.json');
    for (const { path, text = '# A note' } of notes) put(path, text, at);
    if (mails !== undefined) {
      state.mails = mails;
      put(INDEX, mails.map((mail) => JSON.stringify(mail)).join('\n'), at);
    }
    const rows = notes.flatMap(({ path, row }) => (row === null ? [] : JSON.stringify({ run: at, path, kind: row.kind ?? 'added', when: row.when ?? null })));
    if (!isRunLost && rows.length > 0) put(`_runs/${at.replaceAll(':', '-')}/changes.jsonl`, `${rows.join('\n')}\n`, at);
  };

  const run = async (day: string, update: Update = {}, isClosed = true): Promise<Ran> => {
    const [logger, places] = [createLoggerFake(), { home: HOME, storeFolder: STORE, workspace: 'work' }];
    // Each read of the clock is one second later, and the update takes one minute.
    const time = { now: Date.parse(`${day}T08:00:00.000Z`) };
    const clock = {
      now: () => {
        time.now += 1000;
        return new Date(time.now);
      },
    };
    const processes = createProcessesFake();
    const isUpdated = { value: false };
    const updating = {
      ...processes,
      run: async (command: ReadonlyArray<string>, options: Parameters<typeof processes.run>[1]) => {
        if (!isUpdated.value) await sync(clock.now().toISOString(), update);
        isUpdated.value = true;
        time.now += 60_000;
        return processes.run(command, options);
      },
    };
    const collected = await createCollect({ files, processes: updating, clock, logger, store: STORE, workspace: 'work', marker: MARKER, home: HOME })([]);
    if (!collected.ok) throw new Error('no collect');
    await files.writeText(COLLECT, JSON.stringify(collected.value));
    const changes = await createChanges({ files, store, clock, logger, ...places, marker: MARKER, plugins: [], accounted: [] })(COLLECT);
    if (!changes.ok) throw new Error(changes.error.message);
    if (isClosed) await createDone({ files, logger, ...places, plugins: [], agentPlugins: [] })(COLLECT);
    const shown = linesOf(fake.written[changes.value.changesFile]).map((line): Shown => JSON.parse(line));
    return { summary: changes.value, changes: shown, paths: shown.map(({ path, key }) => path ?? key ?? ''), digest: fake.written[changes.value.digestFile] ?? '' };
  };

  return {
    files: fake,
    sync,
    run,
    late: () => JSON.parse(fake.written[LATE] ?? '{"places":[]}').places,
    lock: (folder) => {
      state.locked = folder === undefined ? undefined : `${STORE}/${folder}`;
    },
    hold: (paths) => {
      held.clear();
      for (const path of paths) held.add(path);
    },
  };
};
