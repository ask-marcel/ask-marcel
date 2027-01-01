import { isNear, mostUrgentFirst } from './deadline.ts';
import type { FirstPage, TeamRow } from './first-page.ts';
import type { Item } from './items.ts';
import { isDueBy } from './plan-tables.ts';

// One person can have 24 items, each with its date. They must not take the words of the near deadlines in the other parts, so a row of Team
// shows this many, and the count of the others. A near deadline always stays.
const SHOWN = 3;

export const shownInRow = (group: ReadonlyArray<Item>, today: string): { readonly shown: ReadonlyArray<Item>; readonly cut: ReadonlyArray<number> } => {
  const near = group.filter((item) => isNear(item, today)).length;
  const ordered = mostUrgentFirst(group, today);
  const most = Math.max(SHOWN, near);
  return { shown: ordered.slice(0, most), cut: ordered.slice(most).map(({ id }) => id) };
};

// The rows that the agent chose, in the same form: its text stays as it is.
export const withShortTeam = (page: FirstPage, items: ReadonlyArray<Item>, today: string): FirstPage => {
  const known = new Map(items.map((item) => [item.id, item]));
  const shortRow = (row: TeamRow): TeamRow => {
    const { shown, cut } = shownInRow(
      row.ids.flatMap((id) => known.get(id) ?? []),
      today
    );
    return cut.length === 0 ? row : { ...row, ids: shown.map(({ id }) => id), cut };
  };
  return { ...page, team: page.team.map((row) => shortRow(row)) };
};

const nameOf = (who: string): string => who.trim().toLowerCase();
type Person = { readonly names: ReadonlySet<string>; readonly chats: ReadonlySet<string | undefined> };
const personOf = (row: TeamRow, known: ReadonlyMap<number, Item>): Person => {
  const items = row.ids.flatMap((id) => known.get(id) ?? []);
  return { names: new Set([row.who, ...items.flatMap(({ who }) => who ?? [])].map((who) => nameOf(who))), chats: new Set([row.chat, ...items.map(({ keys }) => keys.chat)]) };
};

// For each row, how many more items of its person wait for a chase, also those that the agent did not name. With two chats of one person,
// an item counts for the row of its chat, and else for the first one.
export const moreInRows = (team: ReadonlyArray<TeamRow>, known: ReadonlyMap<number, Item>, rest: ReadonlyArray<Item>, today: string): ReadonlyArray<number> => {
  const people = team.map((row) => personOf(row, known));
  const cut = new Set(team.flatMap((row) => row.cut ?? []));
  const rowOf = ({ id, who, keys }: Item): number => {
    if (cut.has(id)) return team.findIndex((row) => row.cut?.includes(id));
    const isPerson = ({ names }: Person): boolean => who !== null && names.has(nameOf(who));
    const own = people.findIndex((person) => isPerson(person) && person.chats.has(keys.chat));
    return own === -1 ? people.findIndex((person) => isPerson(person)) : own;
  };
  const waiting = rest.filter((item) => cut.has(item.id) || (item.kind === 'waiting' && (isDueBy(item, today) || isNear(item, today))));
  const rows = waiting.map((item) => rowOf(item));
  return team.map((_row, at) => rows.filter((row) => row === at).length);
};
