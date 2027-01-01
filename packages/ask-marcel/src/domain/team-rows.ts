import { isNear, mostUrgentFirst } from './deadline.ts';
import type { FirstPage, TeamRow } from './first-page.ts';
import type { Item } from './items.ts';

// One person can have 24 items, each with its date. They must not take the words of the near deadlines in the other parts, so a row of Team
// shows this many, and the count of the others. A near deadline always stays.
const SHOWN = 3;

export const shownInRow = (group: ReadonlyArray<Item>, today: string): { readonly shown: ReadonlyArray<Item>; readonly more: number } => {
  const near = group.filter((item) => isNear(item, today)).length;
  const shown = mostUrgentFirst(group, today).slice(0, Math.max(SHOWN, near));
  return { shown, more: group.length - shown.length };
};

// The rows that the agent chose, in the same form: its text stays as it is.
export const withShortTeam = (page: FirstPage, items: ReadonlyArray<Item>, today: string): FirstPage => {
  const known = new Map(items.map((item) => [item.id, item]));
  const shortRow = (row: TeamRow): TeamRow => {
    const { shown, more } = shownInRow(
      row.ids.flatMap((id) => known.get(id) ?? []),
      today
    );
    return more === 0 ? row : { ...row, ids: shown.map(({ id }) => id), more };
  };
  return { ...page, team: page.team.map((row) => shortRow(row)) };
};
