import type { SyncedSource } from '../domain/synced-source.ts';
import { syncedSourceIn } from '../domain/synced-source.ts';
import type { Files } from './ports/files.ts';

const sourceAt = async (files: Files, folder: string): Promise<SyncedSource | undefined> => {
  const text = await files.readText(`${folder}/.sync-state.json`);
  return text.ok ? syncedSourceIn(text.value) : undefined;
};

// The folders that can hold a source: not `_runs`, `_archive` and the like.
const foldersIn = async (files: Files, folder: string): Promise<ReadonlyArray<string> | undefined> => {
  const listed = await files.listEntries(folder);
  if (!listed.ok) return undefined;
  return listed.value.filter((entry) => !/^[._]/.test(entry.name)).map((entry) => `${folder}/${entry.name}`);
};

// A folder of the store is a source (`Chats`), or it holds sources (`Teams/<team>`).
const sourcesUnder = async (files: Files, folder: string): Promise<ReadonlyArray<SyncedSource>> => {
  const own = await sourceAt(files, folder);
  if (own !== undefined) return [own];
  const inside = (await foldersIn(files, folder)) ?? [];
  const found = await Promise.all(inside.map(async (one) => sourceAt(files, one)));
  return found.filter((one) => one !== undefined);
};

// The sources that the store keeps now, or nothing when the store cannot be listed.
export const syncedSources = async (files: Files, store: string): Promise<ReadonlyArray<SyncedSource> | undefined> => {
  const folders = await foldersIn(files, store);
  if (folders === undefined) return undefined;
  const found = await Promise.all(folders.map(async (folder) => sourcesUnder(files, folder)));
  return found.flat();
};
