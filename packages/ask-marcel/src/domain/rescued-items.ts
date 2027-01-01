import type { Item } from './items.ts';
import { itemOf } from './items.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// What can still be read of a damaged item file (`items-damaged.ts`). An item is whole, or it is left out: none is repaired or guessed.

// Two different items had one number, for example with an old piece of the file. This one has a new number now.
export type Renumbered = { readonly was: number; readonly now: number };
export type RescuedItems = {
  // `nextId`: the number after the last one that is seen, so that no number of an old plan comes back for other work.
  readonly nextId: number;
  readonly items: ReadonlyArray<Item>;
  // So many items at most cannot be read: a number can have been left free. With `isAtLeast`, it can be more: the start of the file,
  // which has the next number, is damaged too.
  readonly lost: number;
  readonly isAtLeast: boolean;
  readonly renumbered: ReadonlyArray<Renumbered>;
};

// The form in which the program writes the file: each item from a line with this start to a line with this end.
const [START, END] = ['    {', /^ {4}\},?$/];
// Nine digits at most: a number that the damage made very long must not become the next one.
const MOST_ID = 999_999_999;
// The comma after it says that the number is whole: a file can be cut in the middle of one.
const NEXT = /"nextId": ?(\d{1,9}),/;
const IDS = /"id": ?(\d{1,9}),/g;

const blocksIn = (text: string): ReadonlyArray<string> => {
  const blocks: string[] = [];
  let open: string[] | undefined;
  for (const line of text.split(/\r?\n/)) {
    if (line === START) open = [];
    if (open === undefined) continue;
    const isEnd = END.test(line);
    open.push(isEnd ? '    }' : line);
    if (!isEnd) continue;
    blocks.push(open.join('\n'));
    open = undefined;
  }
  return blocks;
};

const wholeIn = (values: ReadonlyArray<unknown>): ReadonlyArray<Item> =>
  values.map((value) => itemOf(value)).filter((item) => item !== undefined && item.id <= MOST_ID) as ReadonlyArray<Item>;

// When the damage took the end of one item and the start of the next one, the rest can look like one item. So a block counts only when it
// is letter for letter what the program writes for these fields: a field that stands there twice, or a seam in a line, is refused.
const fieldsOf = (block: string): Readonly<Record<string, unknown>> => {
  const fields = jsonFieldsOf(block);
  const written = JSON.stringify(fields, undefined, 2).replaceAll('\n', '\n    ');
  return block === `    ${written}` ? fields : {};
};

// Of the items with one number: each different one a single time, the one with the later change first.
const versionsOf = (items: ReadonlyArray<Item>): ReadonlyArray<Item> =>
  items.filter((item, at) => items.slice(0, at).every((earlier) => !Bun.deepEquals(earlier, item))).toSorted((one, other) => other.updated.localeCompare(one.updated));

// A draft and a task belong to one item. When the older one of the items with one number names the same draft or task as a newer one,
// closing it, or a change of it, would count for the draft of the other work. What only the older one names stays. The link goes with
// its draft, also when it has another form.
const without = <T extends object>(from: T, name: string): T => Object.fromEntries(Object.entries(from).filter(([one]) => one !== name)) as T;
const apartFrom = (item: Item, newer: ReadonlyArray<Item>): Item => {
  const isShared = (one: 'draft' | 'task'): boolean => item.keys[one] !== undefined && newer.some(({ keys }) => keys[one] === item.keys[one]);
  const isSameLink = item.links.draft !== undefined && newer.some(({ links }) => links.draft === item.links.draft);
  const keys = isShared('task') ? without(item.keys, 'task') : item.keys;
  if (!isSameLink && !isShared('draft')) return { ...item, keys };
  return { ...item, keys: without(keys, 'draft'), links: without(item.links, 'draft') };
};

type Numbered = Pick<RescuedItems, 'items' | 'nextId' | 'renumbered'>;
const withOwnNumbers = (items: ReadonlyArray<Item>, nextId: number): Numbered => {
  const versions = Map.groupBy(items, ({ id }) => id)
    .values()
    .map((same) => versionsOf(same))
    .toArray();
  const others = versions.flatMap((same) => same.slice(1).map((item, at) => apartFrom(item, same.slice(0, at + 1))));
  return {
    items: [...versions.flatMap((same) => same.slice(0, 1)), ...others.map((item, at) => ({ ...item, id: nextId + at }))],
    nextId: nextId + others.length,
    renumbered: others.map(({ id }, at) => ({ was: id, now: nextId + at })),
  };
};

// `least`: the next number is not under it, when a number is known from another place. `free`: the first number that no other place
// shows. A new number is not under it, and it says nothing of what is lost.
export const rescueItems = (text: string, least = 1, free = 1): RescuedItems => {
  const { items: listed } = jsonFieldsOf(text);
  const isList = Array.isArray(listed);
  const whole = wholeIn(isList ? listed : blocksIn(text).map((block) => fieldsOf(block)));
  const next = NEXT.exec(text)?.[1];
  const seen = Math.max(0, ...Array.from(text.matchAll(IDS), ([, digits]) => Number(digits)));
  const nextId = Math.max(Number(next ?? 1), seen + 1, least);
  const numbered = withOwnNumbers(whole, Math.max(nextId, free));
  // With the whole list there, only an item in it can be lost, and not a number that was free before.
  if (isList) return { ...numbered, lost: listed.length - whole.length, isAtLeast: false };
  return { ...numbered, lost: nextId - 1 - new Set(whole.map(({ id }) => id)).size, isAtLeast: next === undefined };
};
