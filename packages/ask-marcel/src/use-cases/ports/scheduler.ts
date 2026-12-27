import type { Result } from '../../domain/result.ts';

// `not-allowed`: the computer refused it, for example by a rule of the company.
export type SchedulerError = { readonly kind: 'not-allowed'; readonly message: string };

// The scheduler of the computer, with the one job of Ask Marcel for this user. It needs no admin rights.
export type Scheduler = {
  readonly isThere: () => Promise<boolean>;
  // Makes the job, or puts the new one in the place of the old one: it starts this command each 30 minutes, with no window.
  readonly make: (command: ReadonlyArray<string>) => Promise<Result<true, SchedulerError>>;
  // A job that is not there is removed too.
  readonly remove: () => Promise<Result<true, SchedulerError>>;
  // Starts the job once, now.
  readonly startNow: () => Promise<void>;
};
