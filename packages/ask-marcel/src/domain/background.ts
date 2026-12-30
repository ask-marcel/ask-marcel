import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { localOf } from './zone-time.ts';

// `.marcel/background.json`: the owner's answer on the background update of the copy, and when it works. With no file, nobody
// asked him yet. The times are of the zone of the plan.
export type Hours = { readonly days: ReadonlyArray<string>; readonly from: string; readonly to: string };
export type Background = Hours & {
  readonly isOn: boolean;
  // When it was switched on last. What failed before that does not count any more.
  readonly since: string;
  // The day on which it goes on.
  readonly pausedUntil: string | null;
  // The scheduler of the computer has a job that starts it. Without one, only a person starts it.
  readonly hasJob?: true;
  // It switched itself off at this time, because nobody used Ask Marcel. The next word of the owner takes this away.
  readonly restedAt?: string;
};

const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// `mon-fri`, `sun-thu` (over the end of the week) or `mon`.
const rangeOf = (text: string): ReadonlyArray<string> | undefined => {
  const [first = '', last = first, ...more] = text.split('-');
  const [start, end] = [WEEK.indexOf(first), WEEK.indexOf(last)];
  if (start === -1 || end === -1 || more.length > 0) return undefined;
  return [...WEEK, ...WEEK].slice(start, (end < start ? end + WEEK.length : end) + 1);
};

// The days of `mon-wed,fri`, from Monday on. Undefined: it is not clear.
export const daysOf = (text: string): ReadonlyArray<string> | undefined => {
  const ranges = text
    .toLowerCase()
    .split(',')
    .map((range) => rangeOf(range));
  return ranges.includes(undefined) ? undefined : WEEK.filter((day) => ranges.some((range) => range?.includes(day)));
};

export const isClockTime = (text: string): boolean => TIME.test(text);
export const isDay = (text: string): boolean => DAY.test(text) && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().startsWith(text);

const isText = (value: unknown): value is string => typeof value === 'string';

// Undefined for a file that says nothing clear: then nothing runs.
export const parseBackground = (text: string): Background | undefined => {
  const { isOn, since, days, from, to, pausedUntil, hasJob, restedAt } = jsonFieldsOf(text);
  if (typeof isOn !== 'boolean' || !isTime(since) || !Array.isArray(days) || !isText(from) || !isText(to)) return undefined;
  return {
    isOn,
    since,
    days: days.filter(isText),
    from,
    to,
    pausedUntil: isText(pausedUntil) ? pausedUntil : null,
    ...(hasJob === true && { hasJob }),
    ...(isTime(restedAt) && { restedAt }),
  };
};

export const backgroundText = (background: Background): string => `${JSON.stringify(background, undefined, 2)}\n`;

export type Moment = 'off' | 'paused' | 'outside-hours' | 'due';

// Is it the time for an update? Both ends of the hours are in them.
export const momentOf = (background: Background | undefined, now: Date, zone: string): Moment => {
  if (background?.isOn !== true) return 'off';
  const { day, time, weekday } = localOf(now.toISOString(), zone);
  if (background.pausedUntil !== null && day < background.pausedUntil) return 'paused';
  const isWorkDay = background.days.includes(weekday.slice(0, 3).toLowerCase());
  return isWorkDay && time >= background.from && time <= background.to ? 'due' : 'outside-hours';
};

// The computer starts an update each half hour, some seconds more or less. A complete one is due after two hours.
const COMPLETE_AFTER_MS = 6_600_000;

// `at`: the start of the last complete update. A time in the future is of a clock that was changed since.
export const isCompleteDue = (at: string | undefined, now: Date): boolean => {
  const age = at === undefined ? -1 : now.getTime() - Date.parse(at);
  return age < 0 || age >= COMPLETE_AFTER_MS;
};
