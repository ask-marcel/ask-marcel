import { mostUrgentFirst, nearDay } from './deadline.ts';
import type { Item } from './items.ts';

// The open work that a new day brings, with no news: its day or its deadline is today, the next working day, or over.
export const dueNow = (items: ReadonlyArray<Item>, today: string): ReadonlyArray<Item> => {
  const near = nearDay(today);
  const isDue = (day: string | null | undefined): boolean => typeof day === 'string' && day <= near;
  return mostUrgentFirst(
    items.filter((item) => item.state === 'open' && (isDue(item.due) || isDue(item.deadline))),
    today
  );
};

// The digest names this many: the plan has them all.
const NAMED = 10;

const lineOf = ({ id, title, due, deadline }: Item): string => {
  const days = [typeof deadline === 'string' ? `deadline ${deadline}` : '', due === null ? '' : `due ${due}`].filter((text) => text !== '');
  return `- #${String(id)} ${title.replaceAll(/\s+/g, ' ').trim()} (${days.join(', ')})`;
};

// The first section after the title, in a run with no news on a new day.
const withNewDay = (digest: string, lines: ReadonlyArray<string>): string => {
  const [title = '', ...rest] = digest.split('\n');
  return [title, '', '## A new day', '', ...lines, '', ...rest.slice(1)].join('\n');
};

export const withDueNow = (digest: string, items: ReadonlyArray<Item>, today: string): string => {
  const more = items.length > NAMED ? [`- and ${String(items.length - NAMED)} more`] : [];
  const text = `Nothing is new, but the last plan is not of ${today}. This open work is late, or due by ${nearDay(today)}. It is not news.`;
  return withNewDay(digest, [text, '', ...items.slice(0, NAMED).map((item) => lineOf(item)), ...more]);
};
export const withUnreadItems = (digest: string, message: string): string =>
  withNewDay(digest, [
    `Nothing is new, but the open work cannot be read: ${message}. Tell the owner. If he has a backup, it can bring the open work back: what is newer than the backup then stands only in the archive folder. Never restore without his yes.`,
  ]);
