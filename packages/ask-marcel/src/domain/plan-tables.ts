import type { Item } from './items.ts';
import { LINK_NAMES } from './items.ts';

// The parts of the plan that come from the item file: each number, date and link is data, not text of the agent.

// A table cell: a bar would end the cell and a line break would end the row.
export const cellOf = (text: string): string => text.replaceAll('|', String.raw`\|`).replaceAll(/\r?\n/g, ' ');

export const tableOf = (head: ReadonlyArray<string>, rows: ReadonlyArray<ReadonlyArray<string>>): string =>
  [`| ${head.join(' | ')} |`, `|${head.map(() => '---|').join('')}`, ...rows.map((row) => `| ${row.map((one) => cellOf(one)).join(' | ')} |`)].join('\n');

export const sectionOf = (title: string, body: string): string => `## ${title}\n\n${body}`;

const isOpen = (item: Item): boolean => item.state === 'open';
const isToDo = (item: Item): boolean => item.kind === 'action' || item.kind === 'task';

// By date, an item with no date last, then by number.
const byDue = (a: Item, b: Item): number => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.id - b.id;

const sortedBy = (items: ReadonlyArray<Item>, keep: (item: Item) => boolean): ReadonlyArray<Item> => items.filter((item) => isOpen(item) && keep(item)).toSorted(byDue);

// `[draft](url), [context](path)` in the order of LINK_NAMES, or '' with no link.
export const linkListOf = (item: Item): string =>
  LINK_NAMES.flatMap((name) => {
    const link = item.links[name];
    return link === undefined ? [] : `[${name}](${link})`;
  }).join(', ');
export const linksOf = (item: Item): string => {
  const links = linkListOf(item);
  return links === '' ? '' : ` (${links})`;
};

// The deadline of an item, when it is another day than the one in its row.
export const deadlineWords = ({ due, deadline }: Item): string => (typeof deadline === 'string' && deadline !== due ? ` (deadline ${deadline})` : '');

export const isDueBy = (item: Item, today: string): boolean => (item.due ?? '9999') <= today;

// The list under the table of today: the actions and tasks due today or before, the oldest first.
export const actionsToday = (items: ReadonlyArray<Item>, today: string): string => {
  const due = sortedBy(items, (item) => isToDo(item) && isDueBy(item, today));
  const late = (item: Item): string => (item.due !== null && item.due < today ? ` (due ${item.due})` : '');
  const lines = due.map((item) => `- #${item.id} ${item.title}${late(item)}${deadlineWords(item)}${linksOf(item)}`);
  return ['Actions today:', ...(lines.length === 0 ? ['- None.'] : lines)].join('\n');
};

const tableOrLine = (rows: ReadonlyArray<ReadonlyArray<string>>, head: ReadonlyArray<string>, none: string): string => (rows.length === 0 ? none : tableOf(head, rows));

export const tasksSection = (items: ReadonlyArray<Item>, today: string): string => {
  const rows = sortedBy(items, (item) => isToDo(item) && !isDueBy(item, today)).map((item) => [
    `#${item.id}`,
    item.due ?? '',
    `${item.title}${deadlineWords(item)}${linksOf(item)}`,
    item.who ?? '',
  ]);
  return sectionOf('Your tasks — next days', tableOrLine(rows, ['Id', 'Date', 'Task', 'With / note'], 'No task.'));
};

export const decisionsSection = (items: ReadonlyArray<Item>): string => {
  const rows = sortedBy(items, (item) => item.kind === 'decision').map((item) => [
    `#${item.id}`,
    `${item.title}${deadlineWords(item)}${linksOf(item)}`,
    item.who ?? '',
    item.due ?? '',
    item.why ?? '',
  ]);
  return sectionOf('Decisions for you', tableOrLine(rows, ['Id', 'Question', 'Who', 'By', 'Why'], 'No open decision.'));
};

export const waitingSection = (items: ReadonlyArray<Item>): string => {
  const rows = sortedBy(items, (item) => item.kind === 'waiting').map((item) => [
    `#${item.id}`,
    item.due ?? '',
    item.who ?? '',
    `${item.title}${deadlineWords(item)}${linksOf(item)}`,
  ]);
  return sectionOf('Waiting on others', tableOrLine(rows, ['Id', 'Chase on', 'Who', 'What'], 'No waiting item.'));
};
