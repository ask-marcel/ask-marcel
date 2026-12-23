import { dayBefore, isDay } from './calendar-day.ts';
import { cellOf, tableOf } from './memory-tidy.ts';

export type StaleFollowUp = { readonly since: string; readonly row: string };

const STALE_DAYS = 60;

// An open follow-up (its State is not `closed ...`) with a Since day more than 60 days ago. A row with a
// Since that is not a day is not listed: tidy names such rows. Nothing here closes a follow-up.
export const staleFollowUps = (text: string, now: Date): ReadonlyArray<StaleFollowUp> => {
  const table = tableOf(text);
  if (table === undefined) return [];
  const limit = dayBefore(now, STALE_DAYS);
  return table.rows.flatMap((row) => {
    const since = cellOf(table, row, 'Since');
    return isDay(since) && since < limit && !cellOf(table, row, 'State').startsWith('closed') ? { since, row } : [];
  });
};
