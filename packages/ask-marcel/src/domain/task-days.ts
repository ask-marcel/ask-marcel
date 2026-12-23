import type { ItemBook } from './items.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// The store read each due day of To Do one day early on a computer in another zone than the owner. The first update of
// ask-marcel-office-sync 0.3.0 puts the note in the folder of the right day, and its change file gives a row `moved` with an
// empty `what`, the same `key` (the task id), and the path before and after. The items that came from the task keep the
// wrong day, because no change of the task follows.

export type TaskDay = { readonly task: string; readonly from: string; readonly to: string };
// `kept`: somebody changed the item after it was made, so the day can be the owner's own.
export type DayFix = { readonly id: number; readonly from: string; readonly to: string; readonly kept: boolean };

const MS_IN_DAY = 86_400_000;
const DAY_FOLDER = /\/(\d{4}-\d{2}-\d{2})\/[^/]+$/;

const dayIn = (path: unknown): string | undefined => (typeof path === 'string' ? DAY_FOLDER.exec(path)?.[1] : undefined);
const isMove = (row: Readonly<Record<string, unknown>>): boolean =>
  row['source_kind'] === 'todo' && row['kind'] === 'moved' && Array.isArray(row['what']) && row['what'].length === 0;

// The tasks whose day the update corrected by one day, from the text of a change file. A cut row names none.
export const correctedDaysIn = (changeFile: string): ReadonlyArray<TaskDay> =>
  changeFile.split('\n').flatMap((line) => {
    const row = jsonFieldsOf(line);
    const [task, from, to] = [row['key'], dayIn(row['previous_path']), dayIn(row['path'])];
    if (typeof task !== 'string' || from === undefined || to === undefined || !isMove(row)) return [];
    return Date.parse(to) - Date.parse(from) === MS_IN_DAY ? { task, from, to } : [];
  });

// Only an item that still has the wrong day changes, and it keeps its times: this is no change of the owner. An item that a
// stopped run corrected before is a fix again, so that the plan is made with its day.
export const fixDays = (book: ItemBook, days: ReadonlyArray<TaskDay>): { readonly book: ItemBook; readonly fixes: ReadonlyArray<DayFix> } => {
  const fixes = book.items.flatMap((item) => {
    const isSame = item.updated === item.since;
    const day = days.find(({ task, from, to }) => item.keys.task === task && (item.due === from || (isSame && item.due === to)));
    const isLive = item.state === 'open' || item.state === 'no-answer';
    return day === undefined || !isLive ? [] : { id: item.id, from: day.from, to: day.to, kept: !isSame };
  });
  const right = new Map(fixes.flatMap((fix) => (fix.kept ? [] : [[fix.id, fix.to] as const])));
  return { book: { ...book, items: book.items.map((item) => ({ ...item, due: right.get(item.id) ?? item.due })) }, fixes };
};
