import type { FirstPage } from '../domain/first-page.ts';
import type { Item } from '../domain/items.ts';
import type { PlanText } from '../domain/plan-text.ts';
import type { PlanView } from '../domain/plan-view.ts';
import { renderWeek } from '../domain/week-file.ts';
import { manyItems, NO_TEXT, viewOf } from './page-world.ts';

// The week file of an invented plan, and what a test reads of its first page.
export const SHORT = '# Plan, Monday 2026-12-07\n\nUpdated\n\n# Annex\n';
export const weekOf = (fields: Partial<PlanView>, old = ''): { readonly plan: string; readonly firstPage?: string } => {
  const week = renderWeek(viewOf(fields), old);
  if (!week.ok) throw new Error(week.error.message);
  return week.value;
};
export const pageOf = (fields: Partial<PlanView>): string => weekOf(fields, SHORT).plan.split('\n# Annex\n', 1)[0] ?? '';
export const sectionIn = (page: string, title: string): string =>
  page
    .split(`\n## ${title}\n`, 2)[1]
    ?.split(/\n## |\n\nLater: |\n\nWith no date: |\n\nWrite your own remarks/, 1)[0]
    ?.trim() ?? 'none';
export const textWith = (firstPage: Partial<FirstPage>, text: Partial<PlanText> = {}): PlanText => ({
  ...NO_TEXT,
  ...text,
  firstPage: { now: [], decide: [], notes: [], team: [], ...firstPage },
});
// Items that make each plan long, and that are due on no day.
export const LATER = manyItems(60).map((item): Item => ({ ...item, id: item.id + 1000, kind: 'task', due: '2026-12-20' }));
// The numbers of the items that have a row: the first cell or the start of a line, and in Team the last cell.
export const rowIds = (page: string): ReadonlyArray<string> => {
  const team = page.split('\n## Team\n', 2)[1] ?? '';
  const own = Array.from(page.matchAll(/^(?:\| |- )(#\d+) /gm), ([, id = '']) => id);
  const cells = Array.from(team.matchAll(/ \| (#\d[^|]*) \|$/gm), ([, ids = '']) => ids);
  return [...own, ...cells.flatMap((ids) => ids.match(/#\d+/g) ?? [])];
};
export const countsIn = (page: string): number =>
  page.matchAll(/^(?:Also due today or late|Other decisions|Also to chase today or late|Later|With no date): \*\*(\d+)\*\*/gm).reduce((sum, [, count]) => sum + Number(count), 0);
