import type { Item } from './items.ts';

// The items that must stand on the first page: their deadline is today or the next working day. `due` cannot tell it, because it is
// the day to do the work.

const MS_IN_DAY = 86_400_000;
const [FRIDAY, SATURDAY] = [5, 6];

const dayAfter = (day: string, days: number): string => new Date(Date.parse(day) + days * MS_IN_DAY).toISOString().slice(0, 10);
export const tomorrowOf = (today: string): string => dayAfter(today, 1);

const daysToNext = (weekday: number): number => {
  if (weekday === FRIDAY) return 3;
  return weekday === SATURDAY ? 2 : 1;
};
// The last day that counts as tomorrow. On a Friday that is Monday: nobody works on the days between.
export const nearDay = (today: string): string => dayAfter(today, daysToNext(new Date(today).getUTCDay()));

const deadlineOf = (item: Item): string => item.deadline ?? '';

export const isNear = (item: Item, today: string): boolean => item.state === 'open' && deadlineOf(item) >= today && deadlineOf(item) <= nearDay(today);
const isPassed = (item: Item, today: string): boolean => deadlineOf(item) !== '' && deadlineOf(item) < today;
export const isUrgent = (item: Item, today: string): boolean => isNear(item, today) || isPassed(item, today);

const rankOf = (item: Item, today: string): number => {
  if (isNear(item, today)) return 0;
  return isPassed(item, today) ? 1 : 2;
};

// The near deadlines first, then those that passed, the newest first. The others keep their order.
export const mostUrgentFirst = (items: ReadonlyArray<Item>, today: string): ReadonlyArray<Item> =>
  items.toSorted((one, other) => {
    const rank = rankOf(one, today);
    const byRank = rank - rankOf(other, today);
    if (byRank !== 0 || rank === 2) return byRank;
    const byDay = deadlineOf(one).localeCompare(deadlineOf(other));
    return rank === 0 ? byDay : -byDay;
  });
