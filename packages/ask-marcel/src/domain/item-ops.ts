import { isDay } from './calendar-day.ts';
import type { Item, ItemBook, ItemKeys, ItemKind, ItemLinks } from './items.ts';
import { ITEM_KINDS, KEY_NAMES, LINK_NAMES, SAME_ITEM_KEYS } from './items.ts';
import type { MailIndex } from './reply-proof.ts';
import { replyProblem } from './reply-proof.ts';
import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// The fields that an add or an update can give. An update changes only the fields that it names.
type ItemFields = {
  readonly title?: string;
  readonly due?: string | null;
  readonly deadline?: string | null;
  readonly who?: string | null;
  readonly keys?: ItemKeys;
  readonly links?: ItemLinks;
  readonly why?: string;
};
// Who or what says that an item is done. `mail`: the owner replied by mail, and the message index must prove it.
// `chat` and `other` (a closed task, a decision): no file of the store proves them, so `why` says it.
type DoneClose =
  { readonly state: 'done'; readonly by: 'mail'; readonly sent?: string; readonly why?: string } | { readonly state: 'done'; readonly by: 'chat' | 'other'; readonly why: string };
type CloseFields = DoneClose | { readonly state: 'no-answer' | 'dropped'; readonly why?: string };
export type ItemOperation =
  | (ItemFields & { readonly op: 'add'; readonly id?: number; readonly kind: ItemKind; readonly title: string })
  | (ItemFields & { readonly op: 'update'; readonly id: number; readonly kind?: ItemKind })
  | (CloseFields & { readonly op: 'close'; readonly id: number });

// `already-waiting`: the add of a task whose open item waits for a person. `taskDue`: the date of the add, when it comes before the
// chase date of that item, or when the item has none. `deadlineWas`: the deadline that this operation replaced. `laterDeadline`: the one of
// the add of such a task, when it is later than the deadline of the item, which stays.
export type ItemChange = {
  readonly op: ItemOperation['op'];
  readonly id: number;
  readonly result: 'created' | 'updated' | 'reopened' | 'closed' | 'already-waiting';
  readonly taskDue?: string;
  readonly deadlineWas?: string;
  readonly laterDeadline?: string;
};

const CLOSED_STATES: ReadonlyArray<CloseFields['state']> = ['done', 'no-answer', 'dropped'];

type Fields = Readonly<Record<string, unknown>>;
type Checked<T> = Result<T, string>;

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const isDayText = (value: unknown): boolean => typeof value === 'string' && isDay(value);
// A field that is not given, or null, or a value that passes the check.
const nullable = (value: unknown, check: (value: unknown) => boolean): boolean => value === undefined || value === null || check(value);
// The title: needed for an add; when an update gives it, a text.
const titleOk = (title: unknown, needed: boolean): boolean => (title === undefined ? !needed : isText(title));

const textMap = (value: unknown, names: ReadonlyArray<string>, field: string): Checked<Readonly<Record<string, string>> | undefined> => {
  if (value === undefined) return ok(undefined);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return err(`${field} must be an object`);
  for (const [name, text] of Object.entries(value)) {
    if (!names.includes(name)) return err(`${field} can hold ${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`);
    if (!isText(text)) return err(`${field}.${name} must be a text`);
  }
  return ok(value as Readonly<Record<string, string>>);
};

// The first rule that a field breaks, or undefined.
const scalarError = (raw: Fields, needTitle: boolean): string | undefined => {
  const rules: ReadonlyArray<readonly [boolean, string]> = [
    [titleOk(raw['title'], needTitle), 'title must be a text'],
    [nullable(raw['due'], isDayText), 'due must be a day YYYY-MM-DD'],
    [nullable(raw['deadline'], isDayText), 'deadline must be a day YYYY-MM-DD'],
    [nullable(raw['who'], (who) => typeof who === 'string'), 'who must be a text'],
    [raw['why'] === undefined || typeof raw['why'] === 'string', 'why must be a text'],
  ];
  return rules.find(([valid]) => !valid)?.[1];
};

const fieldsOf = (raw: Fields, needTitle: boolean): Checked<ItemFields> => {
  const scalar = scalarError(raw, needTitle);
  if (scalar !== undefined) return err(scalar);
  const keys = textMap(raw['keys'], KEY_NAMES, 'keys');
  if (!keys.ok) return keys;
  const links = textMap(raw['links'], LINK_NAMES, 'links');
  if (!links.ok) return links;
  const given = { title: raw['title'], due: raw['due'], deadline: raw['deadline'], who: raw['who'], why: raw['why'], keys: keys.value, links: links.value };
  return ok(Object.fromEntries(Object.entries(given).filter(([, value]) => value !== undefined)) as ItemFields);
};

const idOf = (value: unknown): Checked<number> => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 ? ok(value) : err('id must be a whole number from 1'));

// A close with `done` says how the item was done. A run that only writes "the reply is sent" in `why` is refused.
const doneOf = (by: unknown, sent: unknown, why: string | undefined): Checked<DoneClose> => {
  if (by === 'mail') {
    if (sent !== undefined && !isText(sent)) return err('sent must be a text');
    return ok({ state: 'done', by, ...(sent !== undefined && { sent }), ...(why !== undefined && { why }) });
  }
  if (by !== 'chat' && by !== 'other') return err('done needs by: mail, chat or other');
  return isText(why) ? ok({ state: 'done', by, why }) : err(`done by ${by} needs why`);
};

const closeFieldsOf = (state: CloseFields['state'], { by, sent }: Fields, why: string | undefined): Checked<CloseFields> => {
  if (sent !== undefined && by !== 'mail') return err('sent is only for by mail');
  return state === 'done' ? doneOf(by, sent, why) : ok({ state, ...(why !== undefined && { why }) });
};

const closeOf = (raw: Fields): Checked<ItemOperation> => {
  const id = idOf(raw['id']);
  if (!id.ok) return id;
  const state = CLOSED_STATES.find((one) => one === raw['state']);
  if (state === undefined) return err('state must be done, no-answer or dropped');
  const why = raw['why'];
  if (why !== undefined && typeof why !== 'string') return err('why must be a text');
  const fields = closeFieldsOf(state, raw, why);
  return fields.ok ? ok({ op: 'close', id: id.value, ...fields.value }) : fields;
};

const kindOf = (value: unknown): Checked<ItemKind> => {
  const kind = ITEM_KINDS.find((one) => one === value);
  return kind === undefined ? err('kind must be action, decision, task or waiting') : ok(kind);
};

const updateOf = (raw: Fields): Checked<ItemOperation> => {
  const id = idOf(raw['id']);
  if (!id.ok) return id;
  const kind = raw['kind'] === undefined ? ok(undefined) : kindOf(raw['kind']);
  if (!kind.ok) return kind;
  const fields = fieldsOf(raw, false);
  return fields.ok ? ok({ op: 'update', id: id.value, ...(kind.value !== undefined && { kind: kind.value }), ...fields.value }) : fields;
};

const addOf = (raw: Fields): Checked<ItemOperation> => {
  const kind = kindOf(raw['kind']);
  if (!kind.ok) return kind;
  const id = raw['id'] === undefined ? ok(undefined) : idOf(raw['id']);
  if (!id.ok) return id;
  const fields = fieldsOf(raw, true);
  if (!fields.ok) return fields;
  return ok({ op: 'add', kind: kind.value, title: fields.value.title ?? '', ...fields.value, ...(id.value !== undefined && { id: id.value }) });
};

const OPERATIONS: Readonly<Record<string, (raw: Fields) => Checked<ItemOperation>>> = { add: addOf, update: updateOf, close: closeOf };

// The fields of each operation, beside `op`. Each other field is refused: without that, the answer says "updated" for a field
// that changed nothing.
const FIELD_NAMES: Readonly<Record<string, ReadonlyArray<string>>> = {
  add: ['id', 'kind', 'title', 'due', 'deadline', 'who', 'keys', 'links', 'why'],
  update: ['id', 'kind', 'title', 'due', 'deadline', 'who', 'keys', 'links', 'why'],
  close: ['id', 'state', 'by', 'sent', 'why'],
};
// What to do instead, for the two fields that an item has and an operation cannot give.
const INSTEAD: ReadonlyArray<readonly [string, string]> = [
  ['kind', '. Only update changes the kind'],
  ['state', '. Only close changes the state'],
];

const unknownFieldError = (op: string, raw: Fields): string | undefined => {
  const names = FIELD_NAMES[op] ?? [];
  const unknown = Object.keys(raw).filter((name) => name !== 'op' && !names.includes(name));
  if (unknown.length === 0) return undefined;
  const instead = INSTEAD.filter(([name]) => unknown.includes(name)).map(([, text]) => text);
  const named = unknown.map((name) => `"${name}"`).join(', ');
  return `no field ${named}: ${op} can hold ${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}${instead.join('')}`;
};

const operationOf = (raw: Fields): Checked<ItemOperation> => {
  const op = raw['op'];
  const read = typeof op === 'string' && Object.hasOwn(OPERATIONS, op) ? OPERATIONS[op] : undefined;
  if (typeof op !== 'string' || read === undefined) return err('op must be add, update or close');
  const unknown = unknownFieldError(op, raw);
  return unknown === undefined ? read(raw) : err(unknown);
};

// The operations file of the agent: `{ "operations": [...] }`. Each operation must be valid: one bad operation
// refuses the whole file, so that the item file never changes in part.
export const parseOperations = (text: string): Result<ReadonlyArray<ItemOperation>, { readonly message: string }> => {
  const list = jsonFieldsOf(text).operations;
  if (!Array.isArray(list)) return err({ message: 'the input has no list of operations' });
  const operations: ItemOperation[] = [];
  for (const [index, raw] of list.entries()) {
    const operation = operationOf(typeof raw === 'object' && raw !== null ? (raw as Fields) : {});
    if (!operation.ok) return err({ message: `operation ${index + 1}: ${operation.error}` });
    operations.push(operation.value);
  }
  return ok(operations);
};

// An add names the same item when the kind is the same and one key of SAME_ITEM_KEYS is the same: an open item, or a no-answer
// item (a newer mail opens it again). A done or dropped item is history: the same thread gives a new item.
const sameItem = (item: Item, kind: ItemKind, keys: ItemKeys): boolean =>
  item.kind === kind && (item.state === 'open' || item.state === 'no-answer') && SAME_ITEM_KEYS.some((name) => keys[name] !== undefined && item.keys[name] === keys[name]);

// The item that an add names again: an open one goes before a no-answer one, else two would be open.
const sameIn = ({ items }: ItemBook, kind: ItemKind, keys: ItemKeys): Item | undefined => {
  const same = items.filter((item) => sameItem(item, kind, keys));
  return same.find((item) => item.state === 'open') ?? same[0];
};

const withFields = (item: Item, fields: ItemFields, now: string): Item => ({
  ...item,
  ...(fields.title !== undefined && { title: fields.title }),
  ...(fields.due !== undefined && { due: fields.due }),
  ...(fields.deadline !== undefined && { deadline: fields.deadline }),
  ...(fields.who !== undefined && { who: fields.who }),
  ...(fields.why !== undefined && { why: fields.why }),
  keys: { ...item.keys, ...fields.keys },
  links: { ...item.links, ...fields.links },
  updated: now,
});

type Step = { readonly book: ItemBook; readonly change: ItemChange };

const replaced = (book: ItemBook, item: Item): ReadonlyArray<Item> => book.items.map((one) => (one.id === item.id ? item : one));

type Add = Extract<ItemOperation, { readonly op: 'add' }>;

// A task of To Do or Planner that waits for a person now is still one piece of work. An add of this task makes no second item, and
// it changes neither the title nor the chase date, nor a key that the item has (the thread of the chase): the answer names the item, and an earlier date of the task.
// The earlier deadline counts, and the answer names the other one: neither is lost with no word.
const waitingTaskOf = ({ items }: ItemBook, { kind, keys }: Pick<Add, 'kind' | 'keys'>): Item | undefined =>
  kind === 'task' && keys?.task !== undefined ? items.find((item) => item.kind === 'waiting' && item.state === 'open' && item.keys.task === keys.task) : undefined;

const replacedDeadline = (before: Item, after: Item): Pick<ItemChange, 'deadlineWas'> =>
  typeof before.deadline === 'string' && before.deadline !== after.deadline ? { deadlineWas: before.deadline } : {};

const alreadyWaiting = (book: ItemBook, item: Item, { due, deadline, keys, links }: ItemFields, now: string): Step => {
  const isEarlier = typeof due === 'string' && (item.due === null || due < item.due);
  const isLater = typeof deadline === 'string' && typeof item.deadline === 'string' && deadline > item.deadline;
  const isTaken = typeof deadline === 'string' ? !isLater : typeof item.deadline !== 'string';
  const after = withFields(item, { ...(isTaken && { deadline }), keys: { ...keys, ...item.keys }, links: { ...links, ...item.links } }, now);
  return {
    book: { ...book, items: replaced(book, after) },
    change: {
      op: 'add',
      id: item.id,
      result: 'already-waiting',
      ...(isEarlier && { taskDue: due }),
      ...replacedDeadline(item, after),
      ...(isLater && { laterDeadline: deadline }),
    },
  };
};

// The add of an item that is there already, or undefined for a new one.
const addedAgain = (book: ItemBook, operation: Add, now: string): Step | undefined => {
  const same = sameIn(book, operation.kind, operation.keys ?? {});
  const waiting = same?.state === 'open' ? undefined : waitingTaskOf(book, operation);
  if (waiting !== undefined) return alreadyWaiting(book, waiting, operation, now);
  if (same === undefined) return undefined;
  const reopened = same.state === 'no-answer';
  const item = { ...withFields(same, operation, now), ...(reopened && { state: 'open' as const, closed: null }) };
  return { book: { ...book, items: replaced(book, item) }, change: { op: 'add', id: same.id, result: reopened ? 'reopened' : 'updated', ...replacedDeadline(same, item) } };
};

const added = (book: ItemBook, operation: Add, now: string): Checked<Step> => {
  if (operation.id !== undefined && book.items.some((item) => item.id === operation.id)) return err(`id ${operation.id} is in use: update it`);
  const again = operation.id === undefined ? addedAgain(book, operation, now) : undefined;
  if (again !== undefined) return ok(again);
  const id = operation.id ?? book.nextId;
  const base: Item = {
    id,
    kind: operation.kind,
    state: 'open',
    title: operation.title,
    due: null,
    who: null,
    keys: {},
    links: {},
    since: now,
    updated: now,
    closed: null,
    why: null,
  };
  const item = withFields(base, operation, now);
  return ok({ book: { nextId: Math.max(book.nextId, id + 1), items: [...book.items, item] }, change: { op: 'add', id, result: 'created' } });
};

const closed = (book: ItemBook, item: Item, operation: Extract<ItemOperation, { readonly op: 'close' }>, now: string, mail: MailIndex | undefined): Checked<Step> => {
  const problem = operation.state === 'done' && operation.by === 'mail' ? replyProblem(item, operation.sent, mail) : undefined;
  if (problem !== undefined) return err(problem);
  const after: Item = { ...item, state: operation.state, closed: now, updated: now, ...(operation.why !== undefined && { why: operation.why }) };
  return ok({ book: { ...book, items: replaced(book, after) }, change: { op: 'close', id: item.id, result: 'closed' } });
};

// Only an add opens a no-answer item again: an update of it would leave no open item.
const sameWorkError = ({ id, state }: Item, kind: ItemKind, item: Item): string =>
  state === 'open'
    ? `item ${id} has the kind ${kind} and the same key: update item ${id}, and close item ${item.id}`
    : `item ${id} has the kind ${kind} and the same key, with the state ${state}: an add with that kind and key opens item ${id} again, then close item ${item.id}`;

// The item with its new fields. Another kind keeps the number and the history. It is refused for a closed item, and when an open or
// no-answer item of that kind is the same work already.
const updated = (book: ItemBook, item: Item, operation: Extract<ItemOperation, { readonly op: 'update' }>, now: string): Checked<Step> => {
  const { kind = item.kind } = operation;
  const after: Item = { ...withFields(item, operation, now), kind };
  if (kind !== item.kind) {
    if (item.state !== 'open') return err(`item ${item.id} is ${item.state}: only an open item can get another kind`);
    const same = book.items.find((one) => one.id !== item.id && sameItem(one, kind, after.keys));
    if (same !== undefined) return err(sameWorkError(same, kind, item));
  }
  return ok({ book: { ...book, items: replaced(book, after) }, change: { op: 'update', id: item.id, result: 'updated', ...replacedDeadline(item, after) } });
};

const step = (book: ItemBook, operation: ItemOperation, now: string, mail: MailIndex | undefined): Checked<Step> => {
  if (operation.op === 'add') return added(book, operation, now);
  const item = book.items.find((one) => one.id === operation.id);
  if (item === undefined) return err(`no item ${operation.id}`);
  if (operation.op === 'update') return updated(book, item, operation, now);
  return closed(book, item, operation, now, mail);
};

// True when an operation says that the owner replied by mail: its proof needs the message index.
export const needsReplyProof = (operations: ReadonlyArray<ItemOperation>): boolean =>
  operations.some((operation) => operation.op === 'close' && operation.state === 'done' && operation.by === 'mail');

// Applies the operations in their order: an operation can name an item that an earlier one added. `mail` proves
// each close by mail: with no `mail`, such a close is refused.
export const applyOperations = (
  book: ItemBook,
  operations: ReadonlyArray<ItemOperation>,
  now: string,
  mail?: MailIndex
): Result<{ readonly book: ItemBook; readonly changes: ReadonlyArray<ItemChange> }, { readonly message: string }> => {
  let current = book;
  const changes: ItemChange[] = [];
  for (const [index, operation] of operations.entries()) {
    const next = step(current, operation, now, mail);
    if (!next.ok) return err({ message: `operation ${index + 1}: ${next.error}` });
    current = next.value.book;
    changes.push(next.value.change);
  }
  return ok({ book: current, changes });
};
