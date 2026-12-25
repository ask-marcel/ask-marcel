import type { Change } from '../domain/changes.ts';
import type { Judgement, LateFolder, NoteRow } from '../domain/late-source.ts';
import { awaitedPlaces, DEPTHS, judgeMail, judgeNote, lateFolders, latePlacesText, lateOf, noteRowsIn, parseLatePlaces, placesAfter, rowsOfNote } from '../domain/late-source.ts';
import type { RunState } from '../domain/run-state.ts';
import { sourceOf } from '../domain/store-sync.ts';
import { isSourceFolder } from '../domain/store-sources.ts';
import { firstCopyAt } from './first-copy.ts';
import { changeFilesAfter } from './group-rewrites.ts';
import type { Files } from './ports/files.ts';
import type { Store } from './ports/store.ts';
import { sourceNameOf } from './synced-sources.ts';

type Places = { readonly files: Files; readonly store: string; readonly home: string };

const latePath = (home: string): string => `${home}/late-sources.json`;

// The folders `depth` levels below a folder, or nothing when one of them cannot be listed. A folder that is not there has none.
const foldersBelow = async (files: Files, store: string, folder: string, depth: number): Promise<ReadonlyArray<string> | undefined> => {
  if (depth === 0) return [folder];
  const listed = await files.listEntries(`${store}/${folder}`);
  if (!listed.ok) return listed.error.kind === 'not-found' ? [] : undefined;
  const below = await Array.fromAsync(
    listed.value.filter((entry) => isSourceFolder(entry)),
    async ({ name }) => foldersBelow(files, store, `${folder}/${name}`, depth - 1)
  );
  return below.every((one) => one !== undefined) ? below.flat() : undefined;
};

// The mail and the calendar: the folder itself is the source. A mailbox whose copy stopped at the start has no list of its messages.
const isThere = async (files: Files, store: string, folder: string): Promise<boolean> => {
  if (folder === 'Mailbox') {
    const index = await files.exists(`${store}/Mailbox/_meta/messages.jsonl`);
    return index.ok && index.value;
  }
  const listed = await files.listEntries(store);
  return listed.ok && listed.value.some(({ name }) => name === folder);
};

const presentIn = async (files: Files, store: string, folder: string): Promise<ReadonlyArray<string> | undefined> => {
  const depth = DEPTHS.get(folder) ?? 0;
  if (depth > 0) return foldersBelow(files, store, folder, depth);
  return (await isThere(files, store, folder)) ? [folder] : [];
};

// A look at the folders that a missing source can come into. A collect looks before its update too, so that a source that comes with
// this update is seen as a late one. `state`: the last closed run, or nothing at the first run and before an update.
export const lookForLate = async (places: Places, { state, at }: { readonly state: RunState | undefined; readonly at: string }): Promise<ReadonlyArray<LateFolder>> => {
  const text = await places.files.readText(latePath(places.home));
  const before = parseLatePlaces(text.ok ? text.value : '');
  const copy = await firstCopyAt(places);
  const names = new Set([...before.map(({ folder }) => folder), ...awaitedPlaces(copy)]);
  const seen = await Array.fromAsync(names, async (folder) => [folder, await presentIn(places.files, places.store, folder)] as const);
  const present = new Map(seen.flatMap(([folder, folders]) => (folders === undefined ? [] : [[folder, folders] as const])));
  const after = placesAfter(before, copy, { at, cursor: state?.cursor, present });
  if (text.ok || after.length > 0) await places.files.writeText(latePath(places.home), latePlacesText(after));
  return state === undefined ? [] : lateFolders(after, state.cursor);
};

type Reading = { readonly files: Files; readonly store: Store; readonly storeFolder: string };

// `older`: the items that are only counted, by their source.
export type Judged = { readonly changes: ReadonlyArray<Change>; readonly older: ReadonlyMap<string, number> };

// What the change files say about each note, by its path.
export const rowsByPath = (texts: ReadonlyArray<string>): ReadonlyMap<string, ReadonlyArray<NoteRow>> => {
  const rows = Map.groupBy(
    texts.flatMap((text) => noteRowsIn(text)),
    ([path]) => path
  );
  return new Map([...rows].map(([path, all]) => [path, all.map(([, row]) => row)]));
};

export const rowsAfter = async (deps: Reading, cursor: number): Promise<ReadonlyMap<string, ReadonlyArray<NoteRow>>> => {
  const found = (await changeFilesAfter(deps, cursor)) ?? [];
  // A file with a cut last line can miss the row of a change, so the files then prove nothing.
  return rowsByPath(found.every((text) => text.endsWith('\n')) ? found : []);
};

const placeOf = (change: Change): string => (change.source === 'file' ? sourceOf(change.path) : 'Mailbox');

// `Teams/Sales` for the folder `Teams/Sales-4f1c09ab`. A place that is no folder in another one has no name of its own.
const shownPlace = async (deps: Reading, place: string): Promise<string> => {
  const top = place.slice(0, place.indexOf('/') + 1);
  return top === '' ? place : `${top}${await sourceNameOf(deps.files, deps.storeFolder, place)}`;
};

// Two sources with one name are one line, with the items of both.
export const countsOf = async (deps: Reading, places: ReadonlyArray<string>): Promise<ReadonlyMap<string, number>> => {
  const names = new Map(await Array.fromAsync(new Set(places), async (place) => [place, await shownPlace(deps, place)] as const));
  return new Map([...Map.groupBy(places, (place) => names.get(place) ?? place)].map(([name, all]) => [name, all.length]));
};

// The changes of the late sources that a run shows. One that can be older, and that nothing proves, has a mark.
export const judgeLate = async (deps: Reading, late: ReadonlyArray<LateFolder>, all: ReadonlyArray<Change>, cursor: number): Promise<Judged> => {
  const changes = all.flatMap((change) => {
    const folder = lateOf(late, change);
    return folder === undefined || change.source === 'plugin' ? [] : { folder, change };
  });
  if (changes.length === 0) return { changes: [], older: new Map() };
  const rows = await rowsAfter(deps, cursor);
  const judge = async ({ folder, change }: (typeof changes)[number]): Promise<Judgement> => {
    if (change.source === 'mail') return judgeMail(folder, change.at);
    const note = await deps.files.readText(`${deps.storeFolder}/${change.path}`);
    return judgeNote(folder, rowsOfNote(rows, change.path), note.ok ? note.value : '');
  };
  const judged = await Array.fromAsync(changes, async (one) => ({ change: one.change, as: await judge(one) }));
  const older = judged.flatMap(({ change, as }) => (as === 'older' ? placeOf(change) : []));
  const shown = judged.flatMap(({ change, as }): Change | ReadonlyArray<Change> => {
    if (as === 'older') return [];
    return as === 'unsure' ? { ...change, maybeOlder: true } : change;
  });
  return { changes: shown, older: await countsOf(deps, older) };
};
