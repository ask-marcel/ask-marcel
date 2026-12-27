import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Scheduler, SchedulerError } from '../use-cases/ports/scheduler.ts';

// A scheduler with the one job. `job` is its command, or undefined. A company can forbid to make it or to delete it.
export type SchedulerFake = Scheduler & { job: ReadonlyArray<string> | undefined; starts: number; readonly forbidden: Set<'make' | 'remove'> };

const refused: Result<never, SchedulerError> = err({ kind: 'not-allowed', message: 'the computer refused it' });

export const createSchedulerFake = (): SchedulerFake => {
  const fake: SchedulerFake = {
    job: undefined,
    starts: 0,
    forbidden: new Set(),
    isThere: async () => fake.job !== undefined,
    make: async (command) => {
      if (fake.forbidden.has('make')) return refused;
      fake.job = command;
      return ok(true);
    },
    remove: async () => {
      if (fake.forbidden.has('remove')) return refused;
      fake.job = undefined;
      return ok(true);
    },
    startNow: async () => {
      fake.starts += fake.job === undefined ? 0 : 1;
    },
  };
  return fake;
};
