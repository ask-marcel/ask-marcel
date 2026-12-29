import { createSystemClock } from '../infra/clock-system.ts';
import { createBunFiles } from '../infra/files-bun.ts';
import { createBunFolderMove } from '../infra/folder-move-bun.ts';
import { createBunPlainFiles } from '../infra/plain-files-bun.ts';
import type { BackupDeps, MakeBackup } from '../use-cases/backup.ts';
import { createBackup } from '../use-cases/backup.ts';

type Environment = Readonly<Record<string, string | undefined>>;
export type BackupPlace = Pick<BackupDeps, 'workspace' | 'home' | 'store' | 'logger' | 'program' | 'computerZone'> & { readonly environment: Environment };

// OneDrive sets these on Windows: the folder of a person, of a company, and the one of the two that was there first.
const ONE_DRIVES = ['OneDrive', 'OneDriveCommercial', 'OneDriveConsumer'];
export const oneDrivesOf = (environment: Environment): ReadonlyArray<string> => ONE_DRIVES.flatMap((name) => environment[name] ?? []);

export const backupFor = ({ environment, ...place }: BackupPlace): { readonly make: MakeBackup } => {
  const ports = { plain: createBunPlainFiles(), files: createBunFiles(), folders: createBunFolderMove(), clock: createSystemClock() };
  return { make: createBackup({ ...ports, ...place, oneDrives: oneDrivesOf(environment) }) };
};
