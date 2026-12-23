import type { NoAccessFile, ProblemReading, UnreadLine, WholePlace } from '../domain/problem-file.ts';
import { isProblemFile, KEEP_RUNS_DAYS, mergeReadings, readProblemFile } from '../domain/problem-file.ts';
import { knownWholeText, parseKnownWhole, parsePlaces, parseUntold, untoldText, withoutTold, withSeen, withUntold } from '../domain/no-access-whole.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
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
// of `.marcel/no-access-whole.json`.
export type NoAccessFound = { readonly list: NoAccess; readonly knownText: string; readonly writes: ReadonlyArray<readonly [string, string]> };

export type NoAccessDeps = { readonly files: Files; readonly store: Store; readonly storeFolder: string; readonly home: string };

// `cursor`: the one of the last run, or nothing at the first run. `at`: the end time of the collect of this run.
export type NoAccessWhen = { readonly cursor: string | undefined; readonly at: string; readonly now: Date };

const [KNOWN_FILE, UNTOLD_FILE] = ['no-access-whole.json', 'no-access-untold.json'];
const MS_IN_DAY = 86_400_000;

// A problem file counts by the time ask-marcel-office-sync wrote it, at the end of its run: a run that started before the cursor and
// ended after it counts. At the first run, each one counts.
const problemFilesOf = (files: ReadonlyArray<StoreFile>, after: number | undefined): ReadonlyArray<string> =>
  files
    .filter((file) => isProblemFile(file.path) && (after === undefined || Date.parse(file.modifiedAt) > after))
    .map((file) => file.path)
    .toSorted((one, other) => one.localeCompare(other));

const readingOf = async (deps: NoAccessDeps, path: string): Promise<ProblemReading> => {
  const text = await deps.files.readText(`${deps.storeFolder}/${path}`);
  if (text.ok) return readProblemFile(path, text.value);
  return { files: [], whole: [], unread: [{ path, why: `the problem file cannot be read: ${text.error.kind}: ${text.error.message}` }] };
};

// The store keeps the run folders 30 days (`--keep-runs`): with an older cursor, some of them can be gone.
const gapOf = (when: NoAccessWhen): boolean => when.cursor !== undefined && Date.parse(when.cursor) < when.now.getTime() - KEEP_RUNS_DAYS * MS_IN_DAY;

const textAt = async (files: Files, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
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
  const readings = await Array.fromAsync(problemFilesOf(listed.value, after), async (path) => readingOf(deps, path));
  const merged = mergeReadings(readings);
  const seen = withSeen(known, merged.whole, when.at, when.cursor, when.now);
  const before = await textAt(deps.files, untoldPath);
  const { fresh, untold } = withUntold(seen, merged.whole, parseUntold(before));
  const knownText = knownWholeText(seen.known);
  const list = { files: merged.files, whole: fresh, unread: merged.unread, gap };
  // First the places that wait: with a stop between the two writes, a place is named two times, and never lost.
  const waiting = before === '' && untold.length === 0 ? [] : [[untoldPath, untoldText(untold)] as const];
  return { list, knownText, writes: [...waiting, [knownPath, knownText]] };
};

// After the plan is written: it names each place of the list of its run (`listFile`), so these wait no more. A file that
// cannot be written lets them come again.
export const keepPlacesTold = async (files: Files, home: string, listFile: string): Promise<void> => {
  const path = `${home}/${UNTOLD_FILE}`;
  const untold = parseUntold(await textAt(files, path));
  const told = parsePlaces(jsonFieldsOf(await textAt(files, listFile))['whole']);
  const left = withoutTold(untold, told);
  if (left.length < untold.length) await files.writeText(path, untoldText(left));
};
