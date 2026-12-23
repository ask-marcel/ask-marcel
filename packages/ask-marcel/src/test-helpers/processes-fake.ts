import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import type { ProcessError, Processes, ProcessOptions, ProcessRun } from '../use-cases/ports/processes.ts';

export type StartedProcess = ProcessOptions & { readonly command: ReadonlyArray<string> };

export type ProcessesFakeSeed = {
  // The outcome of `start`: a process id, or an error.
  readonly startWith?: Result<number, ProcessError>;
  // The process ids that are there.
  readonly running?: ReadonlyArray<number>;
};

export type ProcessesFake = Processes & {
  // Each program the code started and waited for, in order, with its folder and its time limit.
  readonly started: ReadonlyArray<StartedProcess>;
  // Each program the code started in the background, in order, with its folder.
  readonly detached: ReadonlyArray<{ readonly command: ReadonlyArray<string>; readonly cwd: string }>;
};

// The outcome of a command line, keyed by the line with single spaces. A line with no outcome ends with exit code 0.
export const createProcessesFake = (outcomes: Readonly<Record<string, Result<ProcessRun, ProcessError>>> = {}, seed: ProcessesFakeSeed = {}): ProcessesFake => {
  const started: StartedProcess[] = [];
  const detached: Array<{ readonly command: ReadonlyArray<string>; readonly cwd: string }> = [];
  return {
    started,
    detached,
    run: async (command, options) => {
      started.push({ command, ...options });
      return outcomes[command.join(' ')] ?? ok({ exitCode: 0, output: '' });
    },
    start: (command, options) => {
      detached.push({ command, cwd: options.cwd });
      return seed.startWith ?? ok(4242);
    },
    isRunning: (pid) => (seed.running ?? []).includes(pid),
  };
};
