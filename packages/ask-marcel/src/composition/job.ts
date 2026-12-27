import path from 'node:path';
import { createSystemClock } from '../infra/clock-system.ts';
import { createBunFiles } from '../infra/files-bun.ts';
import { createBunFolderMove } from '../infra/folder-move-bun.ts';
import { createWindowsScheduler } from '../infra/scheduler-windows.ts';
import type { Alone } from '../use-cases/alone.ts';
import { createAlone } from '../use-cases/alone.ts';
import type { BackgroundJob } from '../use-cases/background-job.ts';
import { createBackgroundJob, JOB, JOB_RUN } from '../use-cases/background-job.ts';
import type { Logger } from '../use-cases/ports/logger.ts';
import type { Processes } from '../use-cases/ports/processes.ts';
import { userFolderOf } from './updates.ts';

export type JobOptions = {
  readonly processes: Processes;
  readonly logger: Logger;
  readonly self: ReadonlyArray<string>;
  readonly isPackage: boolean;
  readonly platform: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
};

// The job of the background update. Undefined: this computer cannot have one yet. Only the program of the package gets one: a job
// on the source code of a developer would start code that changes.
export const jobFor = ({ processes, logger, self, isPackage, platform, environment }: JobOptions): BackgroundJob | undefined => {
  const [userFolder, systemRoot] = [userFolderOf(platform, environment), environment['SystemRoot'] ?? environment['SYSTEMROOT']];
  if (!isPackage || platform !== 'win32' || userFolder === undefined || systemRoot === undefined) return undefined;
  const [files, folders, clock, pid] = [createBunFiles(), createBunFolderMove(), createSystemClock(), process.pid];
  const aloneOn = (name: string): Alone => createAlone({ files, folders, processes, clock, pid, home: userFolder, name, step: JOB });
  return createBackgroundJob({
    files,
    folders,
    processes,
    clock,
    pid,
    logger,
    userFolder,
    self,
    scheduler: createWindowsScheduler({ processes, clock, folder: userFolder, systemRoot }),
    alone: aloneOn(JOB),
    aloneRunning: aloneOn(JOB_RUN),
    root: path.parse(userFolder).root,
  });
};
