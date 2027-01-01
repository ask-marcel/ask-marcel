import type { Change, FileChange } from './changes.ts';

// A website folder that somebody copied into OneDrive gives 120 files at once, and they would fill the digest. So many files of one folder
// have one line. Only files of a library: each post, chat and task keeps its own line.

// `OneDrive/<owner>/<library>/<folder>`, and the same for a site and a Loop workspace: the first folder of a person is the fourth.
const LIBRARIES: ReadonlySet<string> = new Set(['OneDrive', 'SharePoint sites', 'Loop workspaces']);
const FIRST_FOLDER = 4;
// 40: on a busy day, colleagues can really change 20 files of one shared folder.
const [MANY, NAMED] = [40, 5];

export type FullFolder = { readonly folder: string; readonly files: ReadonlyArray<FileChange> };

// A file with a mark of its own keeps its line: the mark tells the run what to do with this one.
const isPlain = (change: Change): change is FileChange => {
  if (change.source !== 'file') return false;
  const { maybeOwn, maybeOlder, copiedAgain, cameLate, sourceName, messages } = change;
  return [maybeOwn, maybeOlder, copiedAgain, cameLate, sourceName, messages].every((mark) => mark === undefined);
};

const folderAt = (path: string, depth: number): string | undefined => {
  const parts = path.split('/');
  return parts.length > depth ? parts.slice(0, depth).join('/') : undefined;
};

// The highest folder of a person is the group, or the one below it that has all of its files.
const groupOf = (files: ReadonlyArray<FileChange>, folder: string, depth: number): FullFolder => {
  const below = new Set(files.map(({ path }) => folderAt(path, depth + 1)));
  const [only] = below;
  return only !== undefined && below.size === 1 ? groupOf(files, only, depth + 1) : { folder, files };
};

const firstFolder = ({ path }: FileChange): string => (LIBRARIES.has(path.split('/', 1)[0] ?? '') ? (folderAt(path, FIRST_FOLDER) ?? '') : '');

export const fullFoldersIn = (changes: ReadonlyArray<Change>): ReadonlyArray<FullFolder> => {
  const files = changes.filter((change) => isPlain(change));
  return Map.groupBy(files, (file) => firstFolder(file))
    .entries()
    .filter(([folder, inside]) => folder !== '' && inside.length >= MANY)
    .map(([folder, inside]) => groupOf(inside, folder, folder.split('/').length))
    .toArray();
};

const nameOf = ({ path }: FileChange): string => path.slice(path.lastIndexOf('/') + 1);
export const folderLine = ({ folder, files }: FullFolder): string => {
  const at = files.map((file) => file.at).toSorted((one, other) => other.localeCompare(one))[0] ?? '';
  const names = files.slice(0, NAMED).map((file) => nameOf(file));
  return `- ${at} ${files.length} changed files in ${folder}: ${names.join(', ')}, and ${files.length - NAMED} more. Each one has a line in \`changes.jsonl\`: look there for the open items and the people of the plan`;
};
