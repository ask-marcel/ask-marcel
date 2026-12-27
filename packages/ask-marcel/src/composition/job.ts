import path from 'node:path';
import { createSystemClock } from '../infra/clock-system.ts';
import { createBunFiles } from '../infra/files-bun.ts';
import { createBunFolderMove } from '../infra/folder-move-bun.ts';
import { createLinuxScheduler, createMacScheduler } from '../infra/scheduler-unix.ts';
import { createWindowsScheduler } from '../infra/scheduler-windows.ts';
import type { Alone } from '../use-cases/alone.ts';
import { createAlone } from '../use-cases/alone.ts';
import type { BackgroundJob } from '../use-cases/background-job.ts';
import { createBackgroundJob, JOB, JOB_RUN } from '../use-cases/background-job.ts';
import type { Logger } from '../use-cases/ports/logger.ts';
import type { Processes } from '../use-cases/ports/processes.ts';
import type { Scheduler } from '../use-cases/ports/scheduler.ts';
import { userFolderOf } from './updates.ts';

export type JobOptions = {
  readonly processes: Processes;
  readonly logger: Logger;
  readonly self: ReadonlyArray<string>;
  readonly isPackage: boolean;
  readonly platform: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
};

type Place = Pick<JobOptions, 'processes' | 'environment'> & { readonly userFolder: string };
const onWindows = ({ processes, environment, userFolder }: Place): Scheduler | undefined => {
  const systemRoot = environment['SystemRoot'] ?? environment['SYSTEMROOT'];
  return systemRoot === undefined ? undefined : createWindowsScheduler({ processes, clock: createSystemClock(), folder: userFolder, systemRoot });
};
const onLinux = ({ processes, environment }: Place): Scheduler => {
  const { HOME: userHome = '', XDG_CONFIG_HOME: config = '' } = environment;
  return createLinuxScheduler({ processes, configFolder: config === '' ? `${userHome}/.config` : config });
};
const onMac = ({ processes, environment }: Place): Scheduler | undefined => {
  const [{ HOME: userHome = '' }, userId] = [environment, process.getuid?.()];
  return userId === undefined ? undefined : createMacScheduler({ processes, wait: createBunFolderMove().wait, userHome, userId });
};
const SCHEDULERS: Readonly<Record<string, (place: Place) => Scheduler | undefined>> = { win32: onWindows, linux: onLinux, darwin: onMac };

// The job of the background update. Undefined: this computer cannot have one. Only the program of the package gets one: a job
// on the source code of a developer would start code that changes.
export const jobFor = ({ processes, logger, self, isPackage, platform, environment }: JobOptions): BackgroundJob | undefined => {
  const userFolder = userFolderOf(platform, environment);
  if (!isPackage || userFolder === undefined) return undefined;
  const scheduler = SCHEDULERS[platform]?.({ processes, environment, userFolder });
  if (scheduler === undefined) return undefined;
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
    scheduler,
    alone: aloneOn(JOB),
    aloneRunning: aloneOn(JOB_RUN),
    root: path.parse(userFolder).root,
  });
};
