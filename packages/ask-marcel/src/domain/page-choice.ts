import type { FirstPage, PageRow, TeamRow } from './first-page.ts';
import { LIMITS } from './first-page.ts';
import type { Item } from './items.ts';
import { isDueBy } from './plan-tables.ts';
import { cutWords } from './reader-words.ts';

// The rows of the first page when the agent chose none: by date. What is due today comes first, then what is late, the newest
// first: a day with 40 late items must not hide the deadline of today.

const latestFirst = (one: Item, other: Item): number => (other.due ?? '').localeCompare(one.due ?? '') || one.id - other.id;
const earliestFirst = (one: Item, other: Item): number => (one.due ?? '9999').localeCompare(other.due ?? '9999') || one.id - other.id;

const rowOf = (item: Item, words: number): PageRow => ({ id: item.id, text: cutWords(item.title, words) });

// One row for each chat. An item with no chat goes by the name of the person.
const teamOf = (items: ReadonlyArray<Item>): ReadonlyArray<TeamRow> =>
  Map.groupBy(items, (item) => item.keys.chat ?? `who: ${item.who ?? ''}`)
    .values()
    .map((group) => ({
      who: group[0]?.who ?? 'Not known',
      ids: group.map((item) => item.id),
      text: cutWords(group.map((item) => item.title).join('; '), LIMITS.team.words),
    }))
    .toArray();

export const chooseByDate = (items: ReadonlyArray<Item>, today: string): FirstPage => {
  const open = items.filter((item) => item.state === 'open');
  const due = open.filter((item) => isDueBy(item, today)).toSorted(latestFirst);
  const later = open.filter((item) => !isDueBy(item, today)).toSorted(earliestFirst);
  const decisions = [...due, ...later].filter((item) => item.kind === 'decision');
  const toDo = due.filter((item) => item.kind === 'action' || item.kind === 'task');
  return {
    now: toDo.slice(0, LIMITS.now.rows).map((item) => rowOf(item, LIMITS.now.words)),
    decide: decisions.slice(0, LIMITS.decide.rows).map((item) => rowOf(item, LIMITS.decide.words)),
    notes: [],
    team: teamOf(due.filter((item) => item.kind === 'waiting')).slice(0, LIMITS.team.rows),
  };
};

// The page with one row less, out of its longest part: Team before Now, and Now before Decide. Undefined: no row is left.
export const withOneLess = (page: FirstPage): FirstPage | undefined => {
  const longest = (['team', 'now', 'decide'] as const).reduce((one, other) => (page[other].length > page[one].length ? other : one));
  return page[longest].length === 0 ? undefined : { ...page, [longest]: page[longest].slice(0, -1) };
};
