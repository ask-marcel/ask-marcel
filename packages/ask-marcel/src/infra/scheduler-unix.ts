import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { agentText, canServiceStart, serviceText, TIMER_TEXT } from '../domain/unit-text.ts';
import { formatError } from '../domain/utilities/format-error.ts';
import type { Processes } from '../use-cases/ports/processes.ts';
import type { Scheduler, SchedulerError } from '../use-cases/ports/scheduler.ts';

// The schedulers of Linux (systemd) and of Mac (launchd), for the own user. Not tried on a real computer with a desktop yet.

type Control = (...words: ReadonlyArray<string>) => Promise<number>;
const LIMIT_MS = 30_000;
// The exit code of the program with these words, or -1 when it did not run to its end.
const exitCodeOf = async (processes: Pick<Processes, 'run'>, command: ReadonlyArray<string>): Promise<number> => {
  const ran = await processes.run(command, { cwd: '/', timeoutMs: LIMIT_MS });
  return ran.ok ? ran.value.exitCode : -1;
};

type Changed = Result<true, SchedulerError>;
const refused = (message: string): Changed => err({ kind: 'not-allowed', message });
// The work with the files, or the reason why the disk refused it.
const onDisk = async (work: () => Promise<Changed>): Promise<Changed> => {
  try {
    return await work();
  } catch (error) {
    return refused(formatError(error));
  }
};
const textAt = async (file: string): Promise<string | undefined> => {
  const there = Bun.file(file);
  return (await there.exists()) ? there.text() : undefined;
};

export type LinuxSchedulerDeps = { readonly processes: Pick<Processes, 'run'>; readonly configFolder: string };

const [SERVICE, TIMER] = ['ask-marcel-background.service', 'ask-marcel-background.timer'];

export const createLinuxScheduler = ({ processes, configFolder }: LinuxSchedulerDeps): Scheduler => {
  const control: Control = async (...words) => exitCodeOf(processes, ['systemctl', '--user', ...words]);
  const folder = path.join(configFolder, 'systemd', 'user');
  const [service, timer] = [path.join(folder, SERVICE), path.join(folder, TIMER)];
  const isThere = async (): Promise<boolean> => {
    const exitCode = await control('is-active', '--quiet', TIMER);
    return exitCode === 0;
  };
  return {
    isThere,
    make: async (command) =>
      onDisk(async () => {
        if (!canServiceStart(command[0] ?? '')) return refused('systemd starts no program in a folder with a quote or a backslash in its name');
        await mkdir(folder, { recursive: true });
        await Bun.write(service, serviceText(command));
        await Bun.write(timer, TIMER_TEXT);
        await control('daemon-reload');
        const exitCode = await control('enable', '--now', TIMER);
        return exitCode === 0 ? ok(true) : refused(`systemd did not take the job (exit code ${exitCode})`);
      }),
    // An update that runs goes on to its end: only the timer stops.
    remove: async () =>
      onDisk(async () => {
        if ((await textAt(timer)) === undefined) return ok(true);
        const exitCode = await control('disable', '--now', TIMER);
        if (exitCode !== 0 && (await isThere())) return refused(`systemd did not delete the job (exit code ${exitCode})`);
        await rm(timer, { force: true });
        await rm(service, { force: true });
        await control('daemon-reload');
        return ok(true);
      }),
    startNow: async () => {
      await control('start', '--no-block', SERVICE);
    },
  };
};

export type MacSchedulerDeps = {
  readonly processes: Pick<Processes, 'run'>;
  readonly wait: (ms: number) => Promise<void>;
  readonly userHome: string;
  readonly userId: number;
};

const LABEL = 'com.ask-marcel.background';
// launchd ends an old job in its own time, and refuses the new one until then.
const [TRIES, STEP_MS] = [10, 500];

export const createMacScheduler = ({ processes, wait, userHome, userId }: MacSchedulerDeps): Scheduler => {
  const control: Control = async (...words) => exitCodeOf(processes, ['/bin/launchctl', ...words]);
  const [domain, job] = [`gui/${userId}`, `gui/${userId}/${LABEL}`];
  const file = path.join(userHome, 'Library', 'LaunchAgents', `${LABEL}.plist`);
  const isThere = async (): Promise<boolean> => {
    const exitCode = await control('print', job);
    return exitCode === 0;
  };
  const load = async (): Promise<number> => {
    let exitCode = await control('bootstrap', domain, file);
    for (let tries = 1; tries < TRIES; tries += 1) {
      if (exitCode === 0) break;
      await wait(STEP_MS);
      exitCode = await control('bootstrap', domain, file);
    }
    return exitCode;
  };
  return {
    isThere,
    make: async (command) =>
      onDisk(async () => {
        const text = agentText(LABEL, command);
        const isLoaded = await isThere();
        // To load a job again stops the update that runs, so the same job stays.
        if (isLoaded && (await textAt(file)) === text) return ok(true);
        await mkdir(path.dirname(file), { recursive: true });
        await Bun.write(file, text);
        if (isLoaded) await control('bootout', job);
        const exitCode = await load();
        if (exitCode === 0) return ok(true);
        await rm(file, { force: true });
        return refused(`launchd did not take the job (exit code ${exitCode})`);
      }),
    remove: async () =>
      onDisk(async () => {
        await rm(file, { force: true });
        const exitCode = await control('bootout', job);
        return exitCode === 0 || !(await isThere()) ? ok(true) : refused(`launchd did not delete the job (exit code ${exitCode})`);
      }),
    startNow: async () => {
      await control('kickstart', job);
    },
  };
};
