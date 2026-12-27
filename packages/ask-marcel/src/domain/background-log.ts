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

// What failed since the last good update and since the switch on, the oldest first. An update that was stopped (the computer went
// off) says nothing at its end, so the next one shows that it did not work.
export const failuresIn = ({ runs }: BackgroundLog, since: string): ReadonlyArray<BackgroundRun> => {
  const lastDone = runs.findLastIndex(({ result }) => result === 'done');
  return runs.slice(lastDone + 1).filter(({ at, result }, index, all) => at >= since && (result === 'failed' || (result === 'started' && index < all.length - 1)));
};

// Only the owner can help, so one time is enough. Any other failure can pass by itself.
const MANY = 3;
export const lastFailure = (log: BackgroundLog, since: string): BackgroundRun | undefined => {
  const failures = failuresIn(log, since);
  const last = failures.at(-1);
  return last?.cause === 'sign-in' || last?.cause === 'browser' || failures.length >= MANY ? last : undefined;
};

const DAYS_WITH_NAME_MS = 518_400_000;
const sinceWords = (since: string, now: Date, zone: string): string => {
  const { day, time, weekday } = localOf(since, zone);
  if (day === localOf(now.toISOString(), zone).day) return time;
  return `${now.getTime() - Date.parse(since) < DAYS_WITH_NAME_MS ? weekday : day} ${time}`;
};

export type StoppedAt = { readonly now: Date; readonly zone: string };

// Why the background update does not work, for the owner. Undefined: it works, or it is off, or this was only one bad moment.
export const stoppedWords = (background: Background | undefined, log: BackgroundLog, { now, zone }: StoppedAt): string | undefined => {
  const failure = background?.isOn === true ? lastFailure(log, background.since) : undefined;
  if (failure === undefined || background === undefined) return undefined;
  const lastGood = log.lastGood !== null && log.lastGood > background.since ? log.lastGood : background.since;
  return `The background update has not worked since ${sinceWords(lastGood, now, zone)}: ${failure.reason ?? STOPPED}`;
};
