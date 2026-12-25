import type { KeptNote } from '../domain/came-again.ts';
import { isToldBefore, keptNoteOf } from '../domain/came-again.ts';
import type { Change } from '../domain/changes.ts';
import { rowsOfNote } from '../domain/late-source.ts';
import { sourceOf } from '../domain/store-sync.ts';
import type { RecordedSource } from '../domain/synced-source.ts';
import { countsOf, rowsAfter } from './late-sources.ts';
import type { Files } from './ports/files.ts';
import type { Store } from './ports/store.ts';
import { recordedSourceAt } from './synced-sources.ts';

type Reading = { readonly files: Files; readonly store: Store; readonly storeFolder: string };

// `folders`: the new folders of sources that the copy had before in the folder of another one. `told`: the notes in them that an
// earlier run could tell. `counts`: how many, by the name of the source.
export type CameAgain = { readonly folders: ReadonlyArray<string>; readonly told: ReadonlySet<string>; readonly counts: ReadonlyMap<string, number> };

// The other folders of the same kind whose source has the same name.
const twinsOf = async ({ files, storeFolder }: Reading, folder: string, { name }: RecordedSource): Promise<ReadonlyArray<string>> => {
  const top = folder.slice(0, folder.indexOf('/'));
  const listed = await files.listEntries(`${storeFolder}/${top}`);
  const others = (listed.ok ? listed.value : []).map((entry) => `${top}/${entry.name}`).filter((other) => other !== folder);
  const found = await Array.fromAsync(others, async (other) => ({ other, source: await recordedSourceAt(files, storeFolder, other) }));
  return found.flatMap(({ other, source }) => (source?.name.toLowerCase() === name.toLowerCase() ? other : []));
};

// The notes of the source that the folders of the other ones still hold.
const keptIn = async (deps: Reading, twins: ReadonlyArray<string>, id: string): Promise<ReadonlyArray<KeptNote>> => {
  const notes = await Array.fromAsync(twins, async (twin) => {
    const listed = await deps.store.listFiles(`${deps.storeFolder}/${twin}`);
    const paths = (listed.ok ? listed.value : []).flatMap(({ path }) => (path.endsWith('.md') ? `${deps.storeFolder}/${twin}/${path}` : []));
    return Array.fromAsync(paths, async (path) => deps.files.readText(path));
  });
  return notes
    .flat()
    .flatMap((note) => (note.ok ? keptNoteOf(note.value) : []))
    .filter(({ ids }) => ids.has(id));
};

const keptOf = async (deps: Reading, folder: string): Promise<ReadonlyArray<KeptNote>> => {
  const source = folder.includes('/') ? await recordedSourceAt(deps.files, deps.storeFolder, folder) : undefined;
  return source === undefined ? [] : keptIn(deps, await twinsOf(deps, folder, source), source.id);
};

// The items that came a second time, because the update gave a source a folder of its own. `cursor`: the end of the last closed run, and
// `lastStart`: the start of its collect. What changed after that start is news.
export const cameAgain = async (deps: Reading, changes: ReadonlyArray<Change>, cursor: number, lastStart: number): Promise<CameAgain> => {
  const paths = changes.flatMap((change) => (change.source === 'file' ? change.path : []));
  const looked = await Array.fromAsync(new Set(paths.map((path) => sourceOf(path))), async (folder) => [folder, await keptOf(deps, folder)] as const);
  const kept = new Map(looked.filter(([, notes]) => notes.length > 0));
  if (kept.size === 0) return { folders: [], told: new Set(), counts: new Map() };
  const rows = await rowsAfter(deps, cursor);
  const told = await Array.fromAsync(paths, async (path) => {
    const own = kept.get(sourceOf(path)) ?? [];
    const note = own.length === 0 ? undefined : await deps.files.readText(`${deps.storeFolder}/${path}`);
    return note?.ok === true && isToldBefore(rowsOfNote(rows, path), note.value, own, lastStart) ? path : [];
  });
  const counts = await countsOf(
    deps,
    told.flat().map((path) => sourceOf(path))
  );
  return { folders: kept.keys().toArray(), told: new Set(told.flat()), counts };
};
