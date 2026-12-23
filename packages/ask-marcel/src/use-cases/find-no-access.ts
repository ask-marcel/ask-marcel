import type { NoAccessFile, ProblemReading, UnreadLine, WholePlace } from '../domain/problem-file.ts';
import { isProblemFile, KEEP_RUNS_DAYS, mergeReadings, readProblemFile } from '../domain/problem-file.ts';
import { knownWholeText, parseKnownWhole, withSeen } from '../domain/no-access-whole.ts';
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

// The list, and the text of `.marcel/no-access-whole.json` after this run: the caller writes both.
export type NoAccessFound = { readonly list: NoAccess; readonly knownText: string };

export type NoAccessDeps = { readonly files: Files; readonly store: Store; readonly storeFolder: string; readonly home: string };

// `cursor`: the one of the last run, or nothing at the first run. `at`: the end time of the collect of this run.
export type NoAccessWhen = { readonly cursor: string | undefined; readonly at: string; readonly now: Date };

const KNOWN_FILE = 'no-access-whole.json';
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

// Nothing here stops the run: a store or a problem file that cannot be read is an unread line.
export const findNoAccess = async (deps: NoAccessDeps, when: NoAccessWhen): Promise<NoAccessFound> => {
  const knownRead = await deps.files.readText(`${deps.home}/${KNOWN_FILE}`);
  const known = parseKnownWhole(knownRead.ok ? knownRead.value : '');
  const gap = gapOf(when);
  const listed = await deps.store.listFiles(deps.storeFolder);
  if (!listed.ok) {
    const unread = [{ path: deps.storeFolder, why: `the store cannot be listed: ${listed.error.kind}: ${listed.error.message}` }];
    return { list: { files: [], whole: [], unread, gap }, knownText: knownWholeText(known) };
  }
  const after = when.cursor === undefined ? undefined : Date.parse(when.cursor);
  const readings = await Array.fromAsync(problemFilesOf(listed.value, after), async (path) => readingOf(deps, path));
  const merged = mergeReadings(readings);
  const seen = withSeen(known, merged.whole, when.at, when.cursor, when.now);
  return { list: { files: merged.files, whole: seen.fresh, unread: merged.unread, gap }, knownText: knownWholeText(seen.known) };
};

// The path of the known places in the workspace folder.
export const knownWholePath = (home: string): string => `${home}/${KNOWN_FILE}`;
