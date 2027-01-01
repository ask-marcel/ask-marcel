import { isNear, isUrgent, mostUrgentFirst } from './deadline.ts';
import type { FirstPage, PageRow, TeamRow } from './first-page.ts';
import { idsOf, LIMITS, NO_ROWS, partOf } from './first-page.ts';
import type { Item } from './items.ts';
import { isDueBy } from './plan-tables.ts';
import { shownInRow } from './team-rows.ts';
import { cutWords } from './reader-words.ts';

// The rows of the first page when the agent chose none: by date. The deadlines come first (`deadline.ts`). Then what is due today, then
// what is late, the newest first: a day with 40 late items must not hide what is due today.

const latestFirst = (one: Item, other: Item): number => (other.due ?? '').localeCompare(one.due ?? '') || one.id - other.id;
const earliestFirst = (one: Item, other: Item): number => (one.due ?? '9999').localeCompare(other.due ?? '9999') || one.id - other.id;

const rowOf = (item: Item, words: number): PageRow => ({ id: item.id, text: cutWords(item.title, words) });

// One row for each chat. An item with no chat goes by the name of the person.
const teamOf = (items: ReadonlyArray<Item>, today: string): ReadonlyArray<TeamRow> =>
  Map.groupBy(items, (item) => item.keys.chat ?? `who: ${item.who ?? ''}`)
    .values()
    .map((group) => {
      const { shown, cut } = shownInRow(group, today);
      const text = cutWords(shown.map((item) => item.title).join('; '), LIMITS.team.words);
      return { who: group[0]?.who ?? 'Not known', ids: shown.map((item) => item.id), text, ...(cut.length > 0 && { cut }) };
    })
    .toArray();

export const chooseByDate = (items: ReadonlyArray<Item>, today: string): FirstPage => {
  const open = items.filter((item) => item.state === 'open');
  const isNow = (item: Item): boolean => isUrgent(item, today) || isDueBy(item, today);
  const due = mostUrgentFirst(open.filter((item) => isNow(item)).toSorted(latestFirst), today);
  const later = open.filter((item) => !isNow(item)).toSorted(earliestFirst);
  const decisions = [...due, ...later].filter((item) => item.kind === 'decision');
  const toDo = due.filter((item) => item.kind === 'action' || item.kind === 'task');
  return {
    now: toDo.slice(0, LIMITS.now.rows).map((item) => rowOf(item, LIMITS.now.words)),
    decide: decisions.slice(0, LIMITS.decide.rows).map((item) => rowOf(item, LIMITS.decide.words)),
    notes: [],
    team: teamOf(
      due.filter((item) => item.kind === 'waiting'),
      today
    ).slice(0, LIMITS.team.rows),
  };
};

// The rows that a page cannot do without: the near deadlines, and what else the program asks for (`forgottenOf` in `first-page.ts`), with
// short texts. An agent could give exactly these rows, so a page that fits in this form is never asked for in vain.
const SHORT = 10;
export const leastRows = (items: ReadonlyArray<Item>, today: string): FirstPage => {
  const open = mostUrgentFirst(
    items.filter((item) => item.state === 'open'),
    today
  );
  const decisions = open.filter((item) => item.kind === 'decision' && (isNear(item, today) || isDueBy(item, today)));
  const toDo = open.filter((item) => (item.kind === 'action' || item.kind === 'task') && (isNear(item, today) || item.due === today));
  const waiting = open.filter((item) => item.kind === 'waiting' && isNear(item, today));
  return {
    now: toDo.slice(0, LIMITS.now.rows).map((item) => rowOf(item, SHORT)),
    decide: decisions.slice(0, LIMITS.decide.rows).map((item) => ({ ...rowOf(item, SHORT), advice: 'Yes' })),
    notes: [],
    team: teamOf(waiting, today).slice(0, LIMITS.team.rows),
  };
};

// The near deadlines of Now that have no row: more than 7 can be near on one day. `week-file.ts` adds them while the page has words.
export const nearWithNoRow = (page: FirstPage, items: ReadonlyArray<Item>, today: string): ReadonlyArray<PageRow> => {
  const shown = new Set(idsOf(page));
  const missing = items.filter((item) => partOf(item) === 'now' && isNear(item, today) && !shown.has(item.id));
  return mostUrgentFirst(missing, today).map((item) => rowOf(item, SHORT));
};

// On a page by date, the decisions stand by their day, the earliest first. The choice above was by what is urgent.
export const decideByDay = (page: FirstPage, items: ReadonlyArray<Item>): FirstPage => {
  const days = new Map(items.map((item) => [item.id, item.due ?? '9999']));
  const dayOf = ({ id }: PageRow): string => days.get(id) ?? '';
  return { ...page, decide: page.decide.toSorted((one, other) => dayOf(one).localeCompare(dayOf(other))) };
};

// The same rows for a page by date, which has no advice.
export const shortRows = (items: ReadonlyArray<Item>, today: string): FirstPage => {
  const least = leastRows(items, today);
  return { ...least, decide: least.decide.map(({ id, text = '' }) => ({ id, text })) };
};

// The page with one row less, out of its longest part: Team before Now, and Now before Decide. A row that must stay goes only when each
// part ends with one. Undefined: no row is left.
export const withOneLess = (page: FirstPage, mustStay: (id: number) => boolean = () => false): FirstPage | undefined => {
  const filled = (['team', 'now', 'decide'] as const).filter((name) => page[name].length > 0);
  const free = filled.filter((name) => idsOf({ ...NO_ROWS, [name]: page[name].slice(-1) }).every((id) => !mustStay(id)));
  // The longest first. Equal parts keep their order.
  const longest = (free.length > 0 ? free : filled).toSorted((one, other) => page[other].length - page[one].length).at(0);
  if (longest === undefined) return undefined;
  return { ...page, [longest]: page[longest].slice(0, -1) };
};
