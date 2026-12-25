import { jsonFieldsOf } from './utilities/json-fields.ts';

// A source that ask-marcel-office-sync keeps in the store, from its `.sync-state.json`. When the owner stops the copy of a
// source, its folder goes, and this file with it. `parts`: its libraries, channels or chats,
// with the same words as in `failed-part.ts`.
// `unread`: its chats whose last read failed (the list `retry` of the chats). Such a chat stays there until a read of it is
// good, so also when the owner left it.
export type SyncedSource = { readonly kind: string; readonly name: string; readonly parts: ReadonlyArray<string>; readonly unread?: ReadonlyArray<string> };

// The update gives a group and the lists of a site a longer name, because a site can have the same one.
const LABEL_SUFFIX: Readonly<Partial<Record<string, string>>> = { group: ' (group inbox)', lists: ' (lists)' };
const PART_LISTS = [
  ['drives', 'library'],
  ['channels', 'channel'],
  ['chats', 'chat'],
] as const;
const UNREAD = /^its messages could not be read: /;

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Record<string, unknown>;

// A name of Microsoft in one line: a line break in it would make a line of its own in the plan.
export const oneLine = (text: string): string => text.replaceAll(/\s+/g, ' ').trim();

// The id and the name that Microsoft gives the source, or nothing when the file does not say its name.
export type RecordedSource = { readonly id: string; readonly name: string };
export const recordedSourceIn = (text: string): RecordedSource | undefined => {
  const { id, name } = fieldsOf(jsonFieldsOf(text)['source']);
  return typeof name === 'string' && oneLine(name) !== '' ? { id: String(id), name: oneLine(name) } : undefined;
};

export const syncedSourceIn = (text: string): SyncedSource | undefined => {
  const state = jsonFieldsOf(text);
  const { kind, name } = fieldsOf(state['source']);
  if (typeof kind !== 'string' || typeof name !== 'string') return undefined;
  const parts = PART_LISTS.flatMap(([list, word]) => Object.values(fieldsOf(state[list])).map((part) => `${word} ${oneLine(String(fieldsOf(part)['name']))}`));
  const unread = Object.values(fieldsOf(state['retry'])).flatMap((value) => {
    const { name: chat, reason } = fieldsOf(value);
    return typeof chat === 'string' && UNREAD.test(String(reason)) ? `chat ${oneLine(chat)}` : [];
  });
  return { kind, name: `${oneLine(name)}${LABEL_SUFFIX[kind] ?? ''}`, parts, ...(unread.length > 0 && { unread }) };
};
