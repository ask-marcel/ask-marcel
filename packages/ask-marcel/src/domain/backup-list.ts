import { isPlanName } from './plan-file.ts';

// What a backup holds: a fixed list, and nothing else. A path is from the `.marcel` folder with `/`; the week plan, which is in
// the work folder, has only its name. The same list says what a restore takes out of a zip.
export type BackupPart = 'items' | 'memory' | 'plugins' | 'plugins-off' | 'plan';

const MONTH = /^\d{4}-\d{2}$/;
const LONGEST_NAME = 200;
// What Windows cannot have in a name, and signs that nobody sees.
const BAD_SIGNS = /[\\/:*?"<>|\p{C}]/u;
const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)\./i;

const isTextName = (name: string): boolean => name.endsWith('.md') && name.length <= LONGEST_NAME && !/^[.\s]/.test(name) && !BAD_SIGNS.test(name) && !RESERVED.test(name);

export const isMonthFolder = (name: string): boolean => MONTH.test(name);

const TEXT_FOLDERS: ReadonlyArray<BackupPart> = ['memory', 'plugins', 'plugins-off'];

// The folder of a text file: one of the three, or a month of `memory/archive`.
const folderPartOf = (folder: string): BackupPart | undefined => {
  const [memory, archive, month = '', ...deeper] = folder.split('/');
  if (memory === 'memory' && archive === 'archive') return isMonthFolder(month) && deeper.length === 0 ? 'memory' : undefined;
  return TEXT_FOLDERS.find((one) => one === folder);
};

// The part of the list that a path belongs to. Undefined: the path is not in the list.
export const partOf = (path: string): BackupPart | undefined => {
  if (path === 'items.json') return 'items';
  if (isPlanName(path)) return 'plan';
  const at = path.lastIndexOf('/');
  return isTextName(path.slice(at + 1)) ? folderPartOf(path.slice(0, at)) : undefined;
};

// Two paths with the same key are one file on Windows and on a Mac.
export const sameNameKey = (path: string): string => path.normalize('NFC').toLowerCase();
