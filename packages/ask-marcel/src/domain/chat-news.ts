import { jsonFieldsOf } from './utilities/json-fields.ts';

// A day note of a chat holds each message of the day, and only some of them are new. No time can tell which: a collect
// reads the chats minutes before its end, and one chat can fail for some runs. The change files of ask-marcel-office-sync
// name each new and each edited message by its id when the store gets it (`docs/change-file.md`, "The rows of the chats").

// `Chats/<chat>/<day>.md`. The card of a shared file is deeper, in `Chats/<chat>/<day>/_linked/`: it holds no messages.
const CHAT_NOTE = /^Chats\/[^/]+\/\d{4}-\d{2}-\d{2}\.md$/;
// A later version gives the day too, for a message of the day beside the note.
const HEADING = /^### (?:(\d{4}-\d{2}-\d{2}) )?(\d{2}:\d{2}) · /;
const ID_LINE = /^message_id `(.+)`$/;

export const isChatNote = (path: string): boolean => CHAT_NOTE.test(path);

// What the change files after the last closed run say. A chat can have rows under two paths, so each id counts in each note.
// `notes`: for each path, if a row names a new message, and if each row names its messages (`isNamed`).
type NoteRows = { readonly hasNew: boolean; readonly isNamed: boolean };
export type ChatRows = { readonly added: ReadonlySet<unknown>; readonly edited: ReadonlySet<unknown>; readonly notes: ReadonlyMap<unknown, NoteRows> };

const listOf = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);

// Undefined when a line is damaged: then an id can be missing.
export const chatRowsIn = (changeFiles: ReadonlyArray<string>): ChatRows | undefined => {
  const [added, edited, notes] = [new Set<unknown>(), new Set<unknown>(), new Map<unknown, NoteRows>()];
  const lines = changeFiles.flatMap((text) => text.split('\n')).filter((line) => line.trim() !== '');
  for (const line of lines) {
    const row = jsonFieldsOf(line);
    if (Object.keys(row).length === 0) return undefined;
    const [news, edits, gone] = [listOf(row['new_message_ids']), listOf(row['edited_message_ids']), listOf(row['removed_message_ids'])];
    for (const id of news) added.add(id);
    for (const id of edits) edited.add(id);
    const before = notes.get(row['path']) ?? { hasNew: false, isNamed: true };
    notes.set(row['path'], { hasNew: before.hasNew || news.length > 0, isNamed: before.isNamed && news.length + edits.length + gone.length > 0 });
  }
  return { added, edited, notes };
};

const MS_IN_DAY = 86_400_000;
// ask-marcel-office-sync deletes a run folder after 30 days in an update of ask-marcel, and after 7 in one by hand.
const SURELY_KEPT_DAYS = 6;
const RUN_FOLDER = /^(\d{4}-\d{2}-\d{2}T\d{2})-(\d{2})-(\d{2}\.\d{3}Z)\//;

// Can a change file after the cursor be deleted? Not in the first days. After them, not while a folder that is one
// day older than the cursor is still there, because the oldest go first. `paths`: the files of `_runs`.
export const canMissRows = (paths: ReadonlyArray<string>, cursor: number, now: Date): boolean => {
  if (now.getTime() - cursor <= SURELY_KEPT_DAYS * MS_IN_DAY) return false;
  const starts = paths.flatMap((path) => {
    const start = RUN_FOLDER.exec(path);
    return start === null ? [] : Date.parse(start.slice(1).join(':'));
  });
  return Math.min(...starts) >= cursor - MS_IN_DAY;
};

// Which messages of a changed note a run reads. To read one two times is better than to lose one, so when the program
// cannot tell, it is all of them. `isExact`: the ids tell.
export type ToRead = { readonly messages: string; readonly isExact: boolean };

export const UNKNOWN: ToRead = { messages: 'all, the store does not say which are new', isExact: false };

// `day`: only when it is not the day of the note.
type Message = { readonly id: string; readonly time: string; readonly day?: string };

// The messages of a note stand in the order of their times.
const messagesIn = (note: string): ReadonlyArray<Message> => {
  let [day, time] = [undefined as string | undefined, '?'];
  return note.split(/\r?\n/).flatMap((line) => {
    const heading = HEADING.exec(line);
    if (heading !== null) [day, time] = [heading[1], heading[2] ?? time];
    const id = ID_LINE.exec(line)?.[1];
    return id === undefined ? [] : { id, time, ...(day !== undefined && { day }) };
  });
};

const wordsOf = (first: Message | undefined, edited: ReadonlyArray<Message>): string => {
  const ids = edited.map(({ id }) => `\`${id}\``).join(', ');
  const also = ids === '' ? '' : `, and the edited message_id ${ids}`;
  if (first !== undefined) return `from ${first.time} on, first message_id \`${first.id}\`${also}`;
  return ids === '' ? 'none is new, one went' : `none is new, only the edited message_id ${ids}`;
};

export const messagesToRead = (note: string, path: string, { added, edited, notes }: ChatRows): ToRead => {
  const messages = messagesIn(note);
  const at = messages.findIndex(({ id }) => added.has(id));
  const own = notes.get(path) ?? { hasNew: false, isNamed: at !== -1 };
  if (!own.isNamed || (at === -1 && own.hasNew)) return UNKNOWN;
  // An edited message after the first new one is read with it.
  const before = at === -1 ? messages : messages.slice(0, at);
  const older = before.filter(({ id }) => edited.has(id));
  return { messages: wordsOf(messages[at], older), isExact: true };
};

// The messages of a note of the first copy of the chats, from `border` on: a day and a time in the zone of the notes, or only
// a day when the zone is not known. Undefined when the note has none.
export const messagesSince = (note: string, path: string, border: string): string | undefined => {
  const noteDay = path.slice(path.lastIndexOf('/') + 1, -'.md'.length);
  const first = messagesIn(note).find(({ day = noteDay, time }) => `${day} ${time}` >= border);
  return first === undefined ? undefined : wordsOf(first, []);
};
