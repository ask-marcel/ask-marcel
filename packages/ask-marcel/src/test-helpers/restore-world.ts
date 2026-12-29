import { backupZipOf } from '../domain/backup-file.ts';
import type { Backup } from '../domain/backup-file.ts';
import type { Alone } from '../use-cases/alone.ts';
import { createBackup } from '../use-cases/backup.ts';
import type { RestoreDeps, RestoreOptions } from '../use-cases/backup-restore.ts';
import { createRestore } from '../use-cases/backup-restore.ts';
import { settleRestore } from '../use-cases/restore-swap.ts';
import { backupWorld, bookOf, HOME, PLUGIN } from './backup-world.ts';
import type { PlainDisk, PlainDiskSeed } from './plain-disk.ts';
import { createProcessesFake } from './processes-fake.ts';

// The work folder of `backup-world.ts`, and a zip of other data to put back.
export const ZIP = '/media/stick/old.zip';
export const OLD_PLAN = 'ask-marcel-plan-2026-11-30.md';
export const SAFETY = '/home/kim/marcel/backups/ask-marcel-backup-2026-12-08-1615.zip';
export const ARCHIVE = `${HOME}/archive/restore-2026-12-08T07-15-00`;
export const IN_ZIP: Readonly<Record<string, string>> = {
  'items.json': bookOf([1, 'open', 'Ask Fabrikam for the price']),
  'memory/profile.md': 'Time zone: Europe/Paris\n',
  'memory/people.md': '| Name |\n',
  'plugins/orders.md': PLUGIN,
  'plugins/tickets.md': PLUGIN.replace('orders', 'tickets'),
  [OLD_PLAN]: '## Your notes\n\nold note\n',
};

const encoder = new TextEncoder();
export const zipOf = (texts: Readonly<Record<string, string>>, change: Partial<Pick<Backup, 'program' | 'leftOut'>> & { readonly at?: Date } = {}): Uint8Array => {
  const files = Object.entries(texts).map(([path, text]) => ({ path, data: encoder.encode(text) }));
  const zip = backupZipOf({ files, leftOut: [], program: '1.2.0', at: new Date('2026-12-01T07:15:00Z'), ...change });
  if (!zip.ok) throw new Error(zip.error);
  return zip.value;
};

const alone: Alone = async (work) => work();

export type RestoreWorld = { readonly disk: PlainDisk; readonly deps: RestoreDeps };
export const restoreWorld = (seed: PlainDiskSeed = {}, change: Partial<RestoreDeps> = {}, zip = zipOf(IN_ZIP)): RestoreWorld => {
  const { disk, deps } = backupWorld({ ...seed, texts: { [ZIP]: zip, ...seed.texts } }, change);
  return { disk, deps: { ...deps, processes: createProcessesFake({}, { running: [7] }), pid: 5, alone, makeBackup: createBackup(deps), ...change } };
};

export const restore = async ({ deps }: RestoreWorld, options: Partial<RestoreOptions> = {}): Promise<unknown> => {
  const done = await createRestore(deps)({ zip: ZIP, apply: true, cloudOk: false, ...options });
  return done.ok ? done.value : done.error;
};
export const settle = async ({ deps }: RestoreWorld): Promise<unknown> => {
  const done = await settleRestore(deps);
  return done.ok ? done.value : done.error;
};

// What a command of Ask Marcel reads in the work folder: all of it, and not the archive of the restores.
export const dataOn = ({ bytes }: PlainDisk): Readonly<Record<string, string>> =>
  Object.fromEntries(
    [...bytes]
      .filter(([path]) => path.startsWith(`${HOME}/`) && !path.startsWith(`${HOME}/archive/`))
      .map(([path, data]) => [path.slice(HOME.length + 1), new TextDecoder().decode(data)])
  );
