import type { Background } from './background.ts';
import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { localOf } from './zone-time.ts';

// `.marcel/background-log.json`: the last updates in the background, with their time, kind and result. It holds no name and no
// text of Microsoft 365: `reason` is one of our own sentences.

// `started`: it did not come to its end so far.
export type BackgroundResult = 'started' | 'done' | 'failed' | 'busy';
export type FailCause = 'sign-in' | 'browser' | 'other';
export type BackgroundRun = {
  readonly at: string;
  readonly result: BackgroundResult;
  readonly kind?: 'small' | 'complete';
  readonly seconds?: number;
  readonly cause?: FailCause;
  readonly reason?: string;
  // Only of a failure: the check of the sign-in before it was good.
  readonly isSignedIn?: true;
  // A window of the sign-in opened and brought nothing. The update itself can be good: the old sign-in works for some time.
  readonly hadWindow?: true;
};
export type BackgroundLog = { readonly lastGood: string | null; readonly runs: ReadonlyArray<BackgroundRun> };

export const NO_LOG: BackgroundLog = { lastGood: null, runs: [] };
// The updates of about two days.
const KEPT = 40;
const RESULTS: ReadonlySet<unknown> = new Set(['started', 'done', 'failed', 'busy']);
const STOPPED = 'the last updates were stopped before their end.';

const isRun = (value: unknown): value is BackgroundRun => {
  const { at, result } = new Object(value) as Readonly<Record<string, unknown>>;
  return isTime(at) && RESULTS.has(result);
};

export const parseBackgroundLog = (text: string): BackgroundLog => {
  const { lastGood, runs } = jsonFieldsOf(text);
  return { lastGood: isTime(lastGood) ? lastGood : null, runs: Array.isArray(runs) ? runs.filter(isRun) : [] };
};

export const backgroundLogText = (log: BackgroundLog): string => `${JSON.stringify(log, undefined, 2)}\n`;

// An entry takes the place of the one that says that the same update started.
export const withRun = (log: BackgroundLog, run: BackgroundRun): BackgroundLog => ({
  lastGood: run.result === 'done' ? run.at : log.lastGood,
  runs: [...log.runs.filter(({ at }) => at !== run.at), run].slice(-KEPT),
});

// Did it fail after the switch on, and after the last pause? The days before a pause say nothing of now.
const isCounted = ({ since, pausedUntil }: Background, at: string, zone: string): boolean => at >= since && (pausedUntil === null || localOf(at, zone).day >= pausedUntil);

// What failed since the last good update, the switch on and the last pause, the oldest first. An update that was stopped (the computer went
// off) says nothing at its end, so the next one shows that it did not work.
const failuresIn = ({ runs }: BackgroundLog, background: Background, zone: string): ReadonlyArray<BackgroundRun> => {
  const lastDone = runs.findLastIndex(({ result }) => result === 'done');
  return runs
    .slice(lastDone + 1)
    .filter(({ at, result }, index, all) => isCounted(background, at, zone) && (result === 'failed' || (result === 'started' && index < all.length - 1)));
};

const [HOLD_MS, SERIES_MS] = [28_800_000, 72_000_000];
// Two windows brought nothing, one after the other: then the next one waits 8 hours, so that they come two times a day at most. After the
// first one, the auth tool tries again soon: a slow page is mostly good then. A sign-in that works lasts about 24 hours, so a window
// more than 20 hours before is of another day, but not when the update did not work since. The update itself goes on in this time.
export const isWindowHeld = ({ runs }: BackgroundLog, since: string, now: Date): boolean => {
  const counted = runs.filter(({ at, result }) => at >= since && result !== 'busy');
  const windows = counted.filter(({ hadWindow }) => hadWindow);
  const [last, before] = [windows.at(-1), windows.at(-2)];
  if (last === undefined || before === undefined) return false;
  const age = now.getTime() - Date.parse(last.at);
  const isNear = Date.parse(last.at) - Date.parse(before.at) < SERIES_MS;
  return age >= 0 && age < HOLD_MS && (isNear || counted[counted.indexOf(last) - 1]?.result !== 'done');
};

// The updates of all work folders of this user, in the order of their times. They have one sign-in, so a window that opened for one of them
// counts for each. A log can be there two times, so each update counts one time.
export const withOtherLogs = (own: BackgroundLog, others: ReadonlyArray<BackgroundLog>): BackgroundLog => {
  const runs = new Map([...others, own].flatMap((log) => log.runs.map((run) => [run.at, run])));
  return {
    ...own,
    runs: runs
      .values()
      .toArray()
      .toSorted((one, other) => one.at.localeCompare(other.at)),
  };
};

const isForOwner = ({ cause }: BackgroundRun): boolean => cause === 'sign-in' || cause === 'browser';
// The last failure that only the owner can end. It counts until an update works, or until a later start finds the sign-in good.
const ownerFailureIn = (failures: ReadonlyArray<BackgroundRun>): BackgroundRun | undefined => {
  const last = failures.findLast((run) => isForOwner(run) || run.isSignedIn === true);
  return last?.isSignedIn === true ? undefined : last;
};
export const failureForOwner = (log: BackgroundLog, background: Background, zone: string): BackgroundRun | undefined => ownerFailureIn(failuresIn(log, background, zone));
// The log when it is known in another way that the sign-in works.
export const withoutOwnerFailures = (log: BackgroundLog): BackgroundLog => ({ ...log, runs: log.runs.filter((run) => !isForOwner(run)) });

// Any other failure can pass by itself.
const MANY = 3;
const DAYS_WITH_NAME_MS = 518_400_000;
export const sinceWords = (since: string, now: Date, zone: string): string => {
  const { day, time, weekday } = localOf(since, zone);
  if (day === localOf(now.toISOString(), zone).day) return time;
  return `${now.getTime() - Date.parse(since) < DAYS_WITH_NAME_MS ? weekday : day} ${time}`;
};

const openFailure = (failures: ReadonlyArray<BackgroundRun>): BackgroundRun | undefined => ownerFailureIn(failures) ?? (failures.length >= MANY ? failures.at(-1) : undefined);

// The last good update or the switch on. After a pause: the first start that failed.
const stoppedSince = (background: Background, { lastGood }: BackgroundLog, failures: ReadonlyArray<BackgroundRun>, zone: string): string => {
  const first = failures.at(0);
  const since = lastGood !== null && lastGood > background.since ? lastGood : background.since;
  return first === undefined || isCounted(background, since, zone) ? since : first.at;
};

export type StoppedAt = { readonly now: Date; readonly zone: string };

// Why the background update does not work, for the owner. Undefined: it works, or it is off, or this was only one bad moment.
export const stoppedWords = (background: Background | undefined, log: BackgroundLog, { now, zone }: StoppedAt): string | undefined => {
  if (background?.isOn !== true) return undefined;
  const failures = failuresIn(log, background, zone);
  const failure = openFailure(failures);
  if (failure === undefined) return undefined;
  return `The background update has not worked since ${sinceWords(stoppedSince(background, log, failures, zone), now, zone)}: ${failure.reason ?? STOPPED}`;
};
