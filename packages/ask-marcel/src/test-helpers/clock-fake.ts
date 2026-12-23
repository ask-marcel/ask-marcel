import type { Clock } from '../use-cases/ports/clock.ts';

const MS_IN_SECOND = 1000;

// A clock that starts at `start` and moves `stepSeconds` forward each time the code reads it.
export const createClockFake = (start: string, stepSeconds: number): Clock => {
  const origin = new Date(start).getTime();
  const reads: number[] = [];
  return {
    now: () => {
      reads.push(reads.length);
      return new Date(origin + (reads.length - 1) * stepSeconds * MS_IN_SECOND);
    },
  };
};
