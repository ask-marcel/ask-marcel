// The lock of the store names its process, and from 0.4.0 also when that process started. The rule is the one of
// ask-marcel-office-sync (its `src/domain/store-lock.ts`): change the two together.

// The start of a process, in one of two forms. Linux counts it from the start of the computer, so no
// clock is in it: `boot <id of this start of the computer> <count>`. Windows and macOS keep the time at
// which the process started, and do not change it when the clock changes.
const BOOT = 'boot ';
export const bootMark = (boot: string, count: string): string => `${BOOT}${boot} ${count}`;

// The program and the system read the same start some milliseconds apart, and the clock can be
// corrected between the two.
const ALLOWED_MS = 60_000;

// A process id is given again after a restart of the computer, so the process that has it now can be
// another program. True only when the two starts prove that. Any doubt is false.
export const isOtherProcess = (kept: unknown, now: string | undefined): boolean => {
  if (typeof kept !== 'string' || now === undefined) return false;
  const [isKeptCount, isCount] = [kept.startsWith(BOOT), now.startsWith(BOOT)];
  // One of each form tells nothing. It must not be read as a time: a date parser can find a year in the count.
  if (isKeptCount || isCount) return isKeptCount && isCount && kept !== now;
  // A text that is no time gives no number, and no number is later than another one.
  return Date.parse(now) > Date.parse(kept) + ALLOWED_MS;
};
