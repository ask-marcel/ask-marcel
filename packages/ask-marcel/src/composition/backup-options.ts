import path from 'node:path';

// `backup`: a zip of the memory, the items, the plugins and the last week plan. `to`: the folder for it.
export type BackupOrder =
  | { readonly kind: 'make'; readonly to?: string; readonly cloudOk: boolean }
  // `backup restore <zip>`: shows what comes and goes. With `apply`, it puts the zip back.
  | { readonly kind: 'restore'; readonly zip: string; readonly apply: boolean; readonly cloudOk: boolean };

// The help of this command, which a refusal of it prints.
export const BACKUP_USAGE = [
  'Usage: ask-marcel backup [--to <folder>] [--cloud-ok] [--workspace <folder>] [--store <folder>]',
  '       ask-marcel backup restore <zip> [--apply] [--cloud-ok] [--workspace <folder>] [--store <folder>]',
].join('\n');

export const RESTORE_WORD = 'restore';
// The zip is the word after `restore`, when it is no flag.
export const zipWord = ([word, zip = '']: ReadonlyArray<string>): string => (word === RESTORE_WORD && !zip.startsWith('--') ? zip : '');

// A path of the owner as a full path with `/`, from the folder that the command runs in.
export const fullPath = (place: string, cwd: string): string => path.resolve(cwd, place).replaceAll(path.sep, '/');

export const backupOrder = (flags: ReadonlyArray<string>, to: string, cwd: string): BackupOrder => {
  const cloudOk = flags.includes('--cloud-ok');
  if (flags[0] === RESTORE_WORD) return { kind: 'restore', zip: fullPath(zipWord(flags), cwd), apply: flags.includes('--apply'), cloudOk };
  return { kind: 'make', ...(to !== '' && { to: fullPath(to, cwd) }), cloudOk };
};
