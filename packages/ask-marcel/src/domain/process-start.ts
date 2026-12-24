// The lock of the store names its process, and from 0.4.0 also when that process started and where its id counts. The rule
// is the one of ask-marcel-office-sync (its `src/domain/store-lock.ts`): change the two together.

// Which process has an id: its start, and `where` this id counts (`isOtherProcess`).
export type ProcessMark = { readonly process: string; readonly where: string };

// The mark in a lock. Undefined: the lock is from 0.3.0, or its mark is not whole.
export const markIn = ({ process, where }: Readonly<Record<string, unknown>>): ProcessMark | undefined =>
  typeof process === 'string' && typeof where === 'string' ? { process, where } : undefined;

// The start of a process, in one of two forms. Linux counts it from the start of the computer, so no
// clock is in it: `boot <id of this start of the computer> <count>`. Windows and macOS keep the time at
// which the process started, and do not change it when the clock changes.
const BOOT = 'boot ';
export const bootMark = (boot: string, count: string): string => `${BOOT}${boot} ${count}`;
const bootOf = (start: string): string => start.slice(0, start.lastIndexOf(' '));

// Where a process id counts: the computer, and on Linux the namespace too, because each container has its
// own process 1. The first namespace of a computer has the same number after each start of it. A container gets a new one.
export const FIRST_NAMESPACE = 'pid:[4026531836]';
export const placeMark = (computer: string, namespace = ''): string => `${computer} ${namespace}`.trim();

// The program and the system read the same start some milliseconds apart, and the clock can be
// corrected between the two.
export const ALLOWED_MS = 60_000;

// A process id is given again after a restart of the computer, so the process that has it now can be
// another program. True only when the two marks prove that. Any doubt is false: another computer or
// another container that shares the folder has a process with the same id, and the one of the lock can run there.
export const isOtherProcess = (kept: ProcessMark | undefined, now: ProcessMark | undefined): boolean => {
  if (kept === undefined || now === undefined || kept.where !== now.where) return false;
  const [isKeptCount, isCount] = [kept.process.startsWith(BOOT), now.process.startsWith(BOOT)];
  if (isKeptCount && isCount) return kept.process !== now.process && (bootOf(kept.process) === bootOf(now.process) || now.where.endsWith(FIRST_NAMESPACE));
  // One of each form tells nothing. It must not be read as a time: a date parser can find a year in the count.
  if (isKeptCount || isCount) return false;
  // A text that is no time gives no number, and no number is later than another one.
  return Date.parse(now.process) > Date.parse(kept.process) + ALLOWED_MS;
};
