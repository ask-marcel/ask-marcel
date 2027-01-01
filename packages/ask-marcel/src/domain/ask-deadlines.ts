import { nearDay } from './deadline.ts';

// The items of an older version say nothing of a deadline, and one run cannot read the sources of 290 of them. So each run asks for some.
type Dated = { readonly id: number; readonly due?: string | null; readonly deadline?: string | null };
// `noDeadlineYet`: the items to look at in this run. `noDeadlineLeft`: how many others the next runs ask for.
export type AskedDeadlines = { readonly noDeadlineYet?: ReadonlyArray<number>; readonly noDeadlineLeft?: number };

const MOST = 20;

// Today and the next working day, then the late ones with the newest first: their deadline can be near too. Then the later days, the
// nearest first, and last those with no day.
const placeOf = (day: string, today: string): number => {
  if (day === '') return 3;
  if (day < today) return 1;
  return day <= nearDay(today) ? 0 : 2;
};
const inOrder = (one: Dated, other: Dated, today: string): number => {
  const [left, right] = [one.due ?? '', other.due ?? ''];
  const byDay = left < today ? right.localeCompare(left) : left.localeCompare(right);
  return placeOf(left, today) - placeOf(right, today) || byDay || one.id - other.id;
};

// Null counts as an answer. Each other item is asked for one time, in parts over the next runs, so that none stays without an answer and
// the count goes down to nothing. In the item file each item has `due`, a day or null. An entry without it is no such item.
export const askDeadlines = (items: ReadonlyArray<Dated>, today: string): AskedDeadlines => {
  const unsaid = items.filter(({ deadline }) => deadline === undefined);
  const asked = unsaid.length === items.length ? unsaid : unsaid.filter(({ due }) => due !== undefined);
  if (asked.length === 0) return {};
  const first = asked.toSorted((one, other) => inOrder(one, other, today)).slice(0, MOST);
  const left = asked.length - first.length;
  return { noDeadlineYet: first.map(({ id }) => id), ...(left > 0 && { noDeadlineLeft: left }) };
};
