import path from 'node:path';

// `backup`: a zip of the memory, the items, the plugins and the last week plan. `to`: the folder for it.
export type BackupOrder = { readonly kind: 'make'; readonly to?: string; readonly cloudOk: boolean };

// The help of this command, which a refusal of it prints.
export const BACKUP_USAGE = 'Usage: ask-marcel backup [--to <folder>] [--cloud-ok] [--workspace <folder>] [--store <folder>]';

// A path of the owner as a full path with `/`, from the folder that the command runs in.
export const fullPath = (place: string, cwd: string): string => path.resolve(cwd, place).replaceAll(path.sep, '/');

export const backupOrder = (flags: ReadonlyArray<string>, to: string, cwd: string): BackupOrder => ({
  kind: 'make',
  ...(to !== '' && { to: fullPath(to, cwd) }),
  cloudOk: flags.includes('--cloud-ok'),
});
