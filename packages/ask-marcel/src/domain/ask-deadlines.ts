import { nearDay } from './deadline.ts';

// The items of an older version say nothing of a deadline, and one run cannot read the sources of 290 of them. So each run asks for some.
type Dated = { readonly id: number; readonly due?: string | null; readonly deadline?: string | null };
// `noDeadlineYet`: the items to look at in this run. `noDeadlineLeft`: how many others the next runs ask for.
export type AskedDeadlines = { readonly noDeadlineYet?: ReadonlyArray<number>; readonly noDeadlineLeft?: number };

const MOST = 20;

// From today on, the nearest first. Then the late ones, the newest first. Then those with no day.
const inOrder = (one: Dated, other: Dated, today: string): number => {
  const [left, right] = [one.due ?? '', other.due ?? ''];
  const byPlace = Number(right >= today) - Number(left >= today);
  const byDay = left >= today ? left.localeCompare(right) : right.localeCompare(left);
  return byPlace || byDay || one.id - other.id;
};

// Null counts as an answer. While no item has one, all are asked for, the nearest first. Later only those whose day comes near: a run
// that stopped half-way, or an item that never got an answer, comes again in time.
export const askDeadlines = (items: ReadonlyArray<Dated>, today: string): AskedDeadlines => {
  const unsaid = items.filter(({ deadline }) => deadline === undefined);
  const near = nearDay(today);
  const asked = unsaid.length === items.length ? unsaid : unsaid.filter(({ due }) => typeof due === 'string' && due <= near);
  if (asked.length === 0) return {};
  const first = asked.toSorted((one, other) => inOrder(one, other, today)).slice(0, MOST);
  const left = asked.length - first.length;
  return { noDeadlineYet: first.map(({ id }) => id), ...(left > 0 && { noDeadlineLeft: left }) };
};
