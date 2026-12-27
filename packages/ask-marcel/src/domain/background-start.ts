import type { Background } from './background.ts';
import { sinceWords } from './background-log.ts';
import type { StoppedAt } from './background-log.ts';
import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { localOf } from './zone-time.ts';

// `.marcel/background-start.json`: the last time that the computer started the update, also when it had nothing to do. When the job was
// deleted or forbidden, nothing fails, and only this time stands still.
export const startText = (at: string): string => `${JSON.stringify({ at })}\n`;
export const parseStart = (text: string): string | undefined => {
  const { at } = jsonFieldsOf(text);
  return isTime(at) ? at : undefined;
};

const MS_IN_DAY = 86_400_000;
// More days than this need no look at each one: some of them were days of work.
const MOST_DAYS = 14;

const momentIn = (utc: string, zone: string): string => {
  const { day, time } = localOf(utc, zone);
  return `${day} ${time}`;
};
const weekdayOf = (day: string): string => localOf(`${day}T12:00:00.000Z`, 'UTC').weekday.slice(0, 3).toLowerCase();

// The days from the one of `from` to the one of `to`, the last ones only when they are many.
const daysTo = (from: string, to: string): ReadonlyArray<string> => {
  const count = Math.min(MOST_DAYS, Math.round((Date.parse(to) - Date.parse(from)) / MS_IN_DAY) + 1);
  return Array.from({ length: Math.max(0, count) }, (_, back) => new Date(Date.parse(to) - back * MS_IN_DAY).toISOString().slice(0, 10));
};

// Since when no update started, when a whole day of the chosen hours went by without one. The hours before the switch on and in a pause
// do not count. Undefined: all is well, or the computer has no job for it.
export const silentSince = (background: Background | undefined, lastStart: string | undefined, { now, zone }: StoppedAt): string | undefined => {
  if (background?.isOn !== true || background.hasJob !== true) return undefined;
  const { since, days, from, to, pausedUntil } = background;
  const last = lastStart !== undefined && lastStart > since ? lastStart : since;
  const [start, end] = [momentIn(last, zone), momentIn(now.toISOString(), zone)];
  const isWithout = (day: string): boolean => days.includes(weekdayOf(day)) && (pausedUntil === null || day >= pausedUntil) && `${day} ${from}` >= start && `${day} ${to}` < end;
  return daysTo(start.slice(0, 10), end.slice(0, 10)).some((day) => isWithout(day)) ? last : undefined;
};

export const silentWords = (since: string, { now, zone }: StoppedAt): string =>
  `The background update has not started since ${sinceWords(since, now, zone)}. Say "switch on the background update".`;
