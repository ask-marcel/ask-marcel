import type { Result } from '../domain/result.ts';
import { createSystemClock } from '../infra/clock-system.ts';
import { createBunFiles } from '../infra/files-bun.ts';
import { createBunFolderMove } from '../infra/folder-move-bun.ts';
import { createBunPlainFiles } from '../infra/plain-files-bun.ts';
import type { BackupDeps, MakeBackup } from '../use-cases/backup.ts';
import { createBackup } from '../use-cases/backup.ts';
import type { Alone } from '../use-cases/alone.ts';
import { createAlone } from '../use-cases/alone.ts';
import type { Restore, RestoreDeps } from '../use-cases/backup-restore.ts';
import { createRestore } from '../use-cases/backup-restore.ts';
import type { ItemsDamaged } from '../use-cases/items-damaged.ts';
import { createItemsDamaged } from '../use-cases/items-damaged.ts';
import type { StepError } from '../use-cases/ports/step-error.ts';
import { RESTORE, settleRestore } from '../use-cases/restore-swap.ts';

type Environment = Readonly<Record<string, string | undefined>>;
export type BackupPlace = Pick<BackupDeps, 'workspace' | 'home' | 'store' | 'logger' | 'program' | 'computerZone'> &
  Pick<RestoreDeps, 'processes' | 'pid'> & { readonly environment: Environment };

// OneDrive sets these on Windows: the folder of a person, of a company, and the one of the two that was there first.
const ONE_DRIVES = ['OneDrive', 'OneDriveCommercial', 'OneDriveConsumer'];
export const oneDrivesOf = (environment: Environment): ReadonlyArray<string> => ONE_DRIVES.flatMap((name) => environment[name] ?? []);

// Each command that changes the items, the memory or the answers on new places has one of these locks. `restore` comes first: `settleRestore` asks for it alone.
const LOCKS = ['restore', 'items', 'people', 'words', 'new-places', 'write-plan'];

export type Backups = { readonly make: MakeBackup; readonly restore: Restore; readonly itemsDamaged: ItemsDamaged };

export const backupFor = ({ environment, processes, pid, ...place }: BackupPlace): Backups => {
  type Work<T> = () => Promise<Result<T, StepError>>;
  const ports = { plain: createBunPlainFiles(), files: createBunFiles(), folders: createBunFolderMove(), clock: createSystemClock() };
  const deps = { ...ports, ...place, oneDrives: oneDrivesOf(environment) };
  const makeBackup = createBackup(deps);
  const locks = LOCKS.map((name) => createAlone({ ...ports, processes, pid, home: place.home, name, step: RESTORE }));
  const alone: Alone = async <T>(work: Work<T>) => locks.reduceRight<Work<T>>((inner, lock) => async () => lock(inner), work)();
  const own = { ...deps, processes, pid, alone };
  return { make: makeBackup, restore: createRestore({ ...own, makeBackup }), itemsDamaged: createItemsDamaged(own) };
};

// Before a command reads the work folder: a restore that was stopped in the middle goes back.
export const settleIn = async ({ processes, pid, home, logger }: Pick<BackupPlace, 'processes' | 'pid' | 'home' | 'logger'>): ReturnType<typeof settleRestore> => {
  const ports = { plain: createBunPlainFiles(), files: createBunFiles(), folders: createBunFolderMove() };
  const alone = createAlone({ ...ports, processes, pid, clock: createSystemClock(), home, name: 'restore', step: RESTORE });
  return settleRestore({ ...ports, logger, home, alone });
};
