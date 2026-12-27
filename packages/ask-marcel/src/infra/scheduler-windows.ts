import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { taskXml, userIdIn } from '../domain/task-xml.ts';
import { formatError } from '../domain/utilities/format-error.ts';
import type { Clock } from '../use-cases/ports/clock.ts';
import type { Processes } from '../use-cases/ports/processes.ts';
import type { Scheduler, SchedulerError } from '../use-cases/ports/scheduler.ts';

// The task scheduler of Windows, through `schtasks`. Its words are in the language of Windows, so only its exit codes count.

export type WindowsSchedulerDeps = {
  readonly processes: Pick<Processes, 'run'>;
  readonly clock: Clock;
  // The folder of this user for the short file that `schtasks` reads.
  readonly folder: string;
  readonly systemRoot: string;
};

const LIMIT_MS = 30_000;
const SOON_MS = 60_000;
const UTF16_MARK = String.fromCodePoint(0xfe_ff);

// The local time with no zone, for example 2026-12-07T09:01:00.
const localTime = (at: Date): string => new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);

// Two users of one computer have a job each, so its name has the id of the user.
const nameOf = (id: string): string => `Ask Marcel background update ${id}`;

const refused = (message: string): Result<never, SchedulerError> => err({ kind: 'not-allowed', message });

export const createWindowsScheduler = ({ processes, clock, folder, systemRoot }: WindowsSchedulerDeps): Scheduler => {
  const inSystem = (program: string): string => `${systemRoot}\\System32\\${program}`;
  const run = async (program: string, words: ReadonlyArray<string>): Promise<{ readonly exitCode: number; readonly output: string }> => {
    const ran = await processes.run([inSystem(program), ...words], { cwd: path.parse(folder).root, timeoutMs: LIMIT_MS });
    return ran.ok ? ran.value : { exitCode: -1, output: '' };
  };
  const userId = async (): Promise<string | undefined> => {
    const { output } = await run('whoami.exe', ['/user', '/fo', 'csv', '/nh']);
    return userIdIn(output);
  };
  const isKnown = async (name: string): Promise<boolean> => {
    const { exitCode } = await run('schtasks.exe', ['/Query', '/TN', name]);
    return exitCode === 0;
  };
  const makeFrom = async (id: string, command: ReadonlyArray<string>): Promise<Result<true, SchedulerError>> => {
    const file = path.join(folder, 'background-job.xml');
    const firstStart = localTime(new Date(clock.now().getTime() + SOON_MS));
    const xml = taskXml({ userId: id, conhost: inSystem('conhost.exe'), command, firstStart });
    try {
      await mkdir(folder, { recursive: true });
      await Bun.write(file, Buffer.from(`${UTF16_MARK}${xml}`, 'utf16le'));
      const { exitCode } = await run('schtasks.exe', ['/Create', '/F', '/TN', nameOf(id), '/XML', file]);
      await rm(file, { force: true });
      return exitCode === 0 ? ok(true) : refused(`the task scheduler of Windows did not take the job (exit code ${exitCode})`);
    } catch (error) {
      return refused(formatError(error));
    }
  };
  return {
    isThere: async () => {
      const id = await userId();
      return id !== undefined && isKnown(nameOf(id));
    },
    make: async (command) => {
      const id = await userId();
      return id === undefined ? refused('Windows did not say who the user is') : makeFrom(id, command);
    },
    remove: async () => {
      const id = await userId();
      if (id === undefined) return refused('Windows did not say who the user is');
      const { exitCode } = await run('schtasks.exe', ['/Delete', '/F', '/TN', nameOf(id)]);
      return exitCode === 0 || !(await isKnown(nameOf(id))) ? ok(true) : refused(`the task scheduler of Windows did not delete the job (exit code ${exitCode})`);
    },
    startNow: async () => {
      const id = await userId();
      if (id !== undefined) await run('schtasks.exe', ['/Run', '/TN', nameOf(id)]);
    },
  };
};
