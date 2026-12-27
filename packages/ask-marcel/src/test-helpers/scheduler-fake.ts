import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Scheduler, SchedulerError } from '../use-cases/ports/scheduler.ts';

// A scheduler with the one job. `job` is its command, or undefined. A company can forbid to make it or to delete it.
// `making`: `late` takes the job and answers after the time limit, and `stops` is a computer that goes off before it is made.
export type SchedulerFake = Scheduler & { job: ReadonlyArray<string> | undefined; starts: number; making: 'works' | 'late' | 'stops'; readonly forbidden: Set<'make' | 'remove'> };

const refused: Result<never, SchedulerError> = err({ kind: 'not-allowed', message: 'the computer refused it' });

export const createSchedulerFake = (): SchedulerFake => {
  const fake: SchedulerFake = {
    job: undefined,
    starts: 0,
    making: 'works',
    forbidden: new Set(),
    isThere: async () => fake.job !== undefined,
    make: async (command) => {
      if (fake.making === 'stops') throw new Error('the computer went off');
      if (fake.forbidden.has('make')) return refused;
      fake.job = command;
      return fake.making === 'late' ? refused : ok(true);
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
