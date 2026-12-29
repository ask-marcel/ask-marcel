import type { Change } from '../domain/changes.ts';
import { CHOSEN_FILE } from '../domain/first-copy.ts';
import { sourceOf } from '../domain/store-sync.ts';
import type { HeldPlaces, HeldSource } from '../domain/held-places.ts';
import { chosenIn, heldPlacesOf, heldSourceIn } from '../domain/held-places.ts';
import type { RecordedSource, SyncedSource } from '../domain/synced-source.ts';
import { recordedSourceIn, syncedSourceIn } from '../domain/synced-source.ts';
import type { Files } from './ports/files.ts';

type Reading<T> = (state: string) => T | undefined;

const sourceAt = async <T>(files: Files, folder: string, read: Reading<T>): Promise<T | undefined> => {
  const text = await files.readText(`${folder}/.sync-state.json`);
  return text.ok ? read(text.value) : undefined;
};

export const recordedSourceAt = async (files: Files, store: string, folder: string): Promise<RecordedSource | undefined> => {
  const text = await files.readText(`${store}/${folder}/.sync-state.json`);
  return text.ok ? recordedSourceIn(text.value) : undefined;
};

// The name of the source in `Teams/Sales-4f1c09ab`: two sources with one name have a folder each, and the owner knows the name
// only. When the record is missing or damaged, it is the name of the folder.
export const sourceNameOf = async (files: Files, store: string, folder: string): Promise<string> => {
  const source = await recordedSourceAt(files, store, folder);
  return source?.name ?? folder.slice(folder.indexOf('/') + 1);
};

// The changes, each one with the name of its source when its folder has another one: the plan shows the owner this name.
export const withSourceNames = async (files: Files, store: string, changes: ReadonlyArray<Change>): Promise<ReadonlyArray<Change>> => {
  const folders = new Set(changes.flatMap((change) => (change.source === 'file' ? sourceOf(change.path) : []))).values().filter((folder) => folder.includes('/'));
  const names = new Map(await Array.fromAsync(folders, async (folder) => [folder, await sourceNameOf(files, store, folder)] as const));
  return changes.map((change) => {
    const folder = change.source === 'file' ? sourceOf(change.path) : '';
    const sourceName = names.get(folder);
    return sourceName === undefined || change.source !== 'file' || folder.endsWith(`/${sourceName}`) ? change : { ...change, sourceName };
  });
};

// The folders that can hold a source: not `_runs`, `_archive` and the like.
const foldersIn = async (files: Files, folder: string): Promise<ReadonlyArray<string>> => {
  const listed = await files.listEntries(folder);
  return listed.ok ? listed.value.filter((entry) => !/^[._]/.test(entry.name)).map((entry) => `${folder}/${entry.name}`) : [];
};

// A folder of the store is a source (`Chats`), or it holds sources (`Teams/<team>`).
const sourcesUnder = async <T>(files: Files, folder: string, read: Reading<T>): Promise<ReadonlyArray<T>> => {
  const own = await sourceAt(files, folder, read);
  if (own !== undefined) return [own];
  const inside = await foldersIn(files, folder);
  const found = await Promise.all(inside.map(async (one) => sourceAt(files, one, read)));
  return found.flatMap((one) => one ?? []);
};

// None when the store cannot be listed.
const allSources = async <T>(files: Files, store: string, read: Reading<T>): Promise<ReadonlyArray<T>> => {
  const folders = await foldersIn(files, store);
  const found = await Promise.all(folders.map(async (folder) => sourcesUnder(files, folder, read)));
  return found.flat();
};

// The sources that the store keeps now.
export const syncedSources = async (files: Files, store: string): Promise<ReadonlyArray<SyncedSource>> => allSources(files, store, syncedSourceIn);

// The kinds of the sources that the store keeps now, and each place that it has or waits for.
export const heldPlaces = async (files: Files, store: string): Promise<{ readonly kinds: ReadonlySet<string>; readonly held: HeldPlaces }> => {
  const sources: ReadonlyArray<HeldSource> = await allSources(files, store, heldSourceIn);
  const chosen = await files.readText(`${store}/${CHOSEN_FILE}`);
  return { kinds: new Set(sources.map(({ kind }) => kind)), held: heldPlacesOf([...sources, ...chosenIn(chosen.ok ? chosen.value : '')]) };
};
