import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import { isJson, jsonFieldsOf } from './utilities/json-fields.ts';

// `.marcel/items.json`: each item of the plan, with a number that never changes and its state. The plan file is a
// view of it. The code writes the whole file at each change.
export const ITEM_KINDS = ['action', 'decision', 'task', 'waiting'] as const;
export const ITEM_STATES = ['open', 'done', 'no-answer', 'dropped'] as const;
export const KEY_NAMES = ['thread', 'message', 'draft', 'task', 'event', 'chat', 'chatMessage', 'recording'] as const;
// The keys that name one piece of work: two items of a kind with one of them in common are the same item. A chat holds
// many asks, and a recording gives many actions, so these two only say where an item comes from.
export const SAME_ITEM_KEYS = ['thread', 'message', 'draft', 'task', 'event', 'chatMessage'] as const;
export const LINK_NAMES = ['draft', 'context'] as const;

export type ItemKind = (typeof ITEM_KINDS)[number];
export type ItemState = (typeof ITEM_STATES)[number];
// The source keys: the thread (`conversationId`), the mail (`internetMessageId`), the draft id, the To Do or Planner
// task id, the event id, the Teams chat id, the id of a chat message, and the id of a recording.
export type ItemKeys = Partial<Record<(typeof KEY_NAMES)[number], string>>;
export type ItemLinks = Partial<Record<(typeof LINK_NAMES)[number], string>>;

export type Item = {
  readonly id: number;
  readonly kind: ItemKind;
  readonly state: ItemState;
  readonly title: string;
  // A day `YYYY-MM-DD`: do on, read by, or chase on.
  readonly due: string | null;
  // The last day on which the work still helps, as a source names it. Not there: not known, also in each file of an older version.
  readonly deadline?: string | null;
  readonly who: string | null;
  readonly keys: ItemKeys;
  readonly links: ItemLinks;
  // Times in UTC.
  readonly since: string;
  readonly updated: string;
  readonly closed: string | null;
  // The reason of the last change, from the agent.
  readonly why: string | null;
};

export type ItemBook = { readonly nextId: number; readonly items: ReadonlyArray<Item> };

export const EMPTY_BOOK: ItemBook = { nextId: 1, items: [] };

const isOneOf = <T extends string>(values: ReadonlyArray<T>, value: unknown): value is T => typeof value === 'string' && (values as ReadonlyArray<string>).includes(value);
const isWhole = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
const isTextOrNull = (value: unknown): value is string | null => value === null || typeof value === 'string';
const isMap = (value: unknown, names: ReadonlyArray<string>): value is Readonly<Record<string, string>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && Object.entries(value).every(([name, text]) => names.includes(name) && typeof text === 'string');

type Fields = Readonly<Record<string, unknown>>;

// Each check of an item that the code wrote. One that fails makes the item file unreadable.
const ITEM_CHECKS: ReadonlyArray<(fields: Fields) => boolean> = [
  (fields) => isWhole(fields['id']),
  (fields) => isOneOf(ITEM_KINDS, fields['kind']),
  (fields) => isOneOf(ITEM_STATES, fields['state']),
  (fields) => ['title', 'since', 'updated'].every((name) => typeof fields[name] === 'string'),
  (fields) => ['due', 'who', 'closed', 'why'].every((name) => isTextOrNull(fields[name])),
  (fields) => fields['deadline'] === undefined || isTextOrNull(fields['deadline']),
  (fields) => isMap(fields['keys'], KEY_NAMES) && isMap(fields['links'], LINK_NAMES),
];

export const itemOf = (value: unknown): Item | undefined => {
  const fields = (typeof value === 'object' && value !== null ? value : {}) as Fields;
  return ITEM_CHECKS.every((check) => check(fields)) ? (fields as Item) : undefined;
};

export const parseItemBook = (text: string): Result<ItemBook, { readonly message: string }> => {
  const fields = jsonFieldsOf(text);
  if (!isWhole(fields.nextId)) return err({ message: 'nextId must be a whole number' });
  if (!Array.isArray(fields.items)) return err({ message: 'no list of items' });
  const items = fields.items.map((raw) => itemOf(raw));
  const bad = items.indexOf(undefined);
  if (bad !== -1) return err({ message: `item ${bad + 1} cannot be read` });
  return ok({ nextId: fields.nextId, items: items as ReadonlyArray<Item> });
};

// Why a text is no item file, for a person. A write that was cut, or a disk fault, leaves a text that is no JSON: no field in it is wrong.
export const itemsFaultOf = (text: string): string | undefined => {
  const book = parseItemBook(text);
  if (book.ok) return undefined;
  return isJson(text) ? book.error.message : 'the file is damaged or cut';
};

export const renderItemBook = (book: ItemBook): string => `${JSON.stringify(book, undefined, 2)}\n`;
