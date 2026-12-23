import { runStamp } from './run-stamp.ts';
import { isTime } from './run-state.ts';

// The mark of a line that waits until the owner heard it: a run gave it and closed.
export type Told = {
  // The start of the collect of the run that gave the line, or null when no run gave it.
  readonly shownIn: string | null;
  // True after that run closed.
  readonly closed: boolean;
};

export const toldIn = ({ shownIn, closed }: Readonly<Record<string, unknown>>): Told => ({ shownIn: isTime(shownIn) ? shownIn : null, closed: closed === true });

// Does the run whose collect started at `startedAt` give the line? A run can give it again, also after its close.
// `pending`: the record of a scheduled run that the owner did not continue. The owner did not see it, so its lines come
// again.
export const isDue = (one: Told, startedAt: string, pending: string): boolean =>
  !one.closed || one.shownIn === startedAt || (one.shownIn !== null && pending.includes(runStamp(new Date(one.shownIn))));

export const asShown = <T extends Told>(one: T, startedAt: string, pending: string): T =>
  isDue(one, startedAt, pending) && one.shownIn !== startedAt ? { ...one, shownIn: startedAt, closed: false } : one;

export const asClosed = <T extends Told>(one: T, startedAt: string): T => (one.shownIn === startedAt ? { ...one, closed: true } : one);
