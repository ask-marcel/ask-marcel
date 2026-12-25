import type { RecordedSource, SyncedSource } from '../domain/synced-source.ts';
import { recordedSourceIn, syncedSourceIn } from '../domain/synced-source.ts';
import type { Files } from './ports/files.ts';

const sourceAt = async (files: Files, folder: string): Promise<SyncedSource | undefined> => {
  const text = await files.readText(`${folder}/.sync-state.json`);
  return text.ok ? syncedSourceIn(text.value) : undefined;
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

// The folders that can hold a source: not `_runs`, `_archive` and the like.
const foldersIn = async (files: Files, folder: string): Promise<ReadonlyArray<string>> => {
  const listed = await files.listEntries(folder);
  return listed.ok ? listed.value.filter((entry) => !/^[._]/.test(entry.name)).map((entry) => `${folder}/${entry.name}`) : [];
};

// A folder of the store is a source (`Chats`), or it holds sources (`Teams/<team>`).
const sourcesUnder = async (files: Files, folder: string): Promise<ReadonlyArray<SyncedSource>> => {
  const own = await sourceAt(files, folder);
  if (own !== undefined) return [own];
  const inside = await foldersIn(files, folder);
  const found = await Promise.all(inside.map(async (one) => sourceAt(files, one)));
  return found.flatMap((one) => one ?? []);
};

// The sources that the store keeps now. None when the store cannot be listed.
export const syncedSources = async (files: Files, store: string): Promise<ReadonlyArray<SyncedSource>> => {
  const folders = await foldersIn(files, store);
  const found = await Promise.all(folders.map(async (folder) => sourcesUnder(files, folder)));
  return found.flat();
};
