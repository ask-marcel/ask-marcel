import type { NoAccessFile, ProblemReading, UnreadLine, WholePlace } from '../domain/problem-file.ts';
import { isProblemFile, KEEP_RUNS_DAYS, mergeReadings, readProblemFile } from '../domain/problem-file.ts';
import { namesCutChats } from '../domain/cut-chats.ts';
import type { FailedRow } from '../domain/failed-part.ts';
import { failedRowsIn } from '../domain/failed-source.ts';
import { keyOf as rowKeyOf, refusedPart } from '../domain/failed-part.ts';
import type { LastLook, Untold } from '../domain/no-access-whole.ts';
import {
  asUntold,
  isSamePlace,
  keptWithIds,
  knownWholeText,
  parseKnownWhole,
  parsePlaces,
  parseUntold,
  seenWithIds,
  untoldText,
  withoutOpen,
  withSeen,
  withShown,
  withUntold,
} from '../domain/no-access-whole.ts';
import { oneLine } from '../domain/synced-source.ts';
import { asClosed } from '../domain/told.ts';
import { lastUpdateOf } from './failed-sources.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import { isInFirstCopy } from '../domain/first-copy.ts';
import { chosenSources } from './first-copy.ts';
import type { Files } from './ports/files.ts';
import type { Store, StoreFile } from './ports/store.ts';

// `<run>/no-access.json`: the shared files that the owner cannot open since the last run, each new full chat or channel
// that refuses the owner, the lines that the program could not read, and `gap`: true when ask-marcel-office-sync can have deleted a
// run folder after the cursor, so that the list can miss files.
export type NoAccess = {
  readonly files: ReadonlyArray<NoAccessFile>;
  readonly whole: ReadonlyArray<WholePlace>;
  readonly unread: ReadonlyArray<UnreadLine>;
  readonly gap: boolean;
};

// The list, and the files of the workspace folder after this run (`writes`): the caller writes them. `knownText` is the one
// of `.marcel/no-access-whole.json`. `isCut`: one of the problem files says that Teams gave a cut list of the chats.
export type NoAccessFound = { readonly list: NoAccess; readonly isCut?: true; readonly knownText: string; readonly writes: ReadonlyArray<readonly [string, string]> };

export type NoAccessDeps = { readonly files: Files; readonly store: Store; readonly storeFolder: string; readonly home: string };

// `cursor`: the one of the last run, or nothing at the first run. `startedAt` and `at`: the start and the end time of the
// collect of this run.
export type NoAccessWhen = { readonly cursor: string | undefined; readonly startedAt?: string; readonly at: string; readonly now: Date };

const [KNOWN_FILE, UNTOLD_FILE, PENDING_FILE] = ['no-access-whole.json', 'no-access-untold.json', 'pending-run.json'];
const MS_IN_DAY = 86_400_000;

// A problem file counts by the time ask-marcel-office-sync wrote it, at the end of its run: a run that started before the cursor and
// ended after it counts. At the first run, each one counts.
const problemFilesOf = (files: ReadonlyArray<StoreFile>, after: number | undefined): ReadonlyArray<string> =>
  files
    .filter((file) => isProblemFile(file.path) && (after === undefined || Date.parse(file.modifiedAt) > after))
    .map((file) => file.path)
    .toSorted((one, other) => one.localeCompare(other));

const readingOf = async (deps: NoAccessDeps, path: string): Promise<ProblemReading & { readonly isCut?: boolean }> => {
  const text = await deps.files.readText(`${deps.storeFolder}/${path}`);
  if (text.ok) return { ...readProblemFile(path, text.value), isCut: namesCutChats(text.value) };
  return { files: [], whole: [], unread: [{ path, why: `the problem file cannot be read: ${text.error.kind}: ${text.error.message}` }] };
};

// The store keeps the run folders 30 days (`--keep-runs`): with an older cursor, some of them can be gone.
const gapOf = (when: NoAccessWhen): boolean => when.cursor !== undefined && Date.parse(when.cursor) < when.now.getTime() - KEEP_RUNS_DAYS * MS_IN_DAY;

const textAt = async (files: Files, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};

const problemFileAt = (at: string): string => `_runs/${at.replaceAll(':', '-')}/problems.jsonl`;

// `failed`: what the update could not read.
type FullLook = LastLook & { readonly failed: ReadonlyArray<FailedRow> };

// The last full update, or nothing when the program cannot tell. It did not ask a place whose source failed. With no problem
// it wrote no problem file, and then it opened each place.
const lastLookOf = async (deps: NoAccessDeps): Promise<FullLook | undefined> => {
  const last = await lastUpdateOf(deps.files, deps.storeFolder);
  if (last === undefined) return undefined;
  const { at, text: rows } = last;
  const [refused, failed] = [readProblemFile('', rows).whole, failedRowsIn(rows)];
  const isFailed = (row: FailedRow, place: WholePlace): boolean => {
    if (row.part === undefined) return rowKeyOf(row) === rowKeyOf({ kind: place.sourceKind, source: oneLine(place.source) });
    return row.id === undefined || place.id === undefined ? rowKeyOf(row) === rowKeyOf(refusedPart(place)) : row.id === place.id;
  };
  return { at, failed, isShut: (place) => refused.some((one) => isSamePlace(one, place)) || failed.some((row) => isFailed(row, place)) };
};

// Nothing here stops the run: a store or a problem file that cannot be read is an unread line.
export const findNoAccess = async (deps: NoAccessDeps, when: NoAccessWhen): Promise<NoAccessFound> => {
  const [knownPath, untoldPath] = [`${deps.home}/${KNOWN_FILE}`, `${deps.home}/${UNTOLD_FILE}`];
  const known = parseKnownWhole(await textAt(deps.files, knownPath));
  const gap = gapOf(when);
  const listed = await deps.store.listFiles(deps.storeFolder);
  if (!listed.ok) {
    const unread = [{ path: deps.storeFolder, why: `the store cannot be listed: ${listed.error.kind}: ${listed.error.message}` }];
    return { list: { files: [], whole: [], unread, gap }, knownText: knownWholeText(known), writes: [] };
  }
  const after = when.cursor === undefined ? undefined : Date.parse(when.cursor);
  const paths = problemFilesOf(listed.value, after);
  const chosen = await chosenSources({ files: deps.files, store: deps.storeFolder });
  // The row of a whole source has its name as the place and as the item. The plan tells it from the list of the first copy.
  const isSource = ({ sourceKind: kind, source, place }: Pick<NoAccessFile, 'sourceKind' | 'source' | 'place'>, part?: string): boolean =>
    place === (part ?? source) && isInFirstCopy(chosen, { kind, source, ...(part !== undefined && part !== source && { part }) });
  const placesIn = <T extends WholePlace>(all: ReadonlyArray<T>): ReadonlyArray<T> => all.filter((one) => !isSource(one));
  const read = await Array.fromAsync(paths, async (path) => readingOf(deps, path));
  // Such a row is no chat and no channel: it goes before the places are compared, also when an older version kept it.
  const readings = read.map((one) => ({ ...one, whole: placesIn(one.whole) }));
  const merged = mergeReadings(readings);
  const look = await lastLookOf(deps);
  const later = readings.flatMap(({ whole }, index) => (look !== undefined && (paths[index] ?? '') > problemFileAt(look.at) ? whole : []));
  const shut = withoutOpen(placesIn(known), merged.whole, later, look);
  const places = seenWithIds(shut.seen, shut.known);
  const failed = look?.failed ?? [];
  const seen = withSeen(keptWithIds(shut.known, places, failed), places, when.at, when.cursor, when.now);
  const before = await textAt(deps.files, untoldPath);
  const run = { startedAt: when.startedAt ?? when.at, pending: await textAt(deps.files, `${deps.home}/${PENDING_FILE}`) };
  const { fresh, untold } = withUntold(seen, places, keptWithIds(parseUntold(before), places, failed), run);
  const knownText = knownWholeText(seen.known);
  const list = { files: merged.files.filter((file) => !isSource(file, file.file)), whole: fresh, unread: merged.unread, gap };
  // First the places that wait: with a stop between the two writes, a place is named two times, and never lost.
  const waiting = before === '' && untold.length === 0 ? [] : [[untoldPath, untoldText(untold)] as const];
  const isCut = read.some((one) => one.isCut === true);
  return { list, knownText, ...(isCut && { isCut }), writes: [...waiting, [knownPath, knownText]] };
};

const changeUntold = async (files: Files, home: string, change: (untold: ReadonlyArray<Untold>) => ReadonlyArray<Untold>): Promise<void> => {
  const path = `${home}/${UNTOLD_FILE}`;
  const before = await textAt(files, path);
  const after = change(parseUntold(before));
  if (before !== '') await files.writeText(path, untoldText(after));
};

// After the plan of a run is written: it names each place of the list of its run (`listFile`). A file that cannot be written
// lets them come again.
export const keepPlacesShown = async (files: Files, home: string, listFile: string, startedAt: string): Promise<void> => {
  const named = parsePlaces(jsonFieldsOf(await textAt(files, listFile))['whole']);
  const run = { startedAt, pending: await textAt(files, `${home}/${PENDING_FILE}`) };
  await changeUntold(files, home, (untold) => withShown(untold, named, run));
};

// After the close of a run: the owner heard of the places that its plan named.
export const closePlaces = async (files: Files, home: string, startedAt: string): Promise<void> =>
  changeUntold(files, home, (untold) => untold.map((one) => asClosed(one, startedAt)));

// An older version of ask-marcel could count a place as told that no plan named, and nothing tells which one. So with no
// file of untold places, each known one is untold: the owner hears of each place one more time.
export const startUntold = async (files: Files, home: string): Promise<void> => {
  const before = await files.readText(`${home}/${UNTOLD_FILE}`);
  if (before.ok || before.error.kind !== 'not-found') return;
  const known = parseKnownWhole(await textAt(files, `${home}/${KNOWN_FILE}`));
  if (known.length > 0) await files.writeText(`${home}/${UNTOLD_FILE}`, untoldText(known.map((place) => asUntold(place))));
};
