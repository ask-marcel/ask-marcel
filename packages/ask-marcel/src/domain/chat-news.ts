import { jsonFieldsOf } from './utilities/json-fields.ts';

// A day note of a chat holds each message of the day, and only some of them are new. No time can tell which: a collect
// reads the chats minutes before its end, and one chat can fail for some runs. The change files of ask-marcel-office-sync
// name each new message by its id when the store gets it (`docs/change-file.md`, "The rows of the chats").

const CHATS_FOLDER = 'Chats/';
// A later version gives the day too, for a message of the day beside the note.
const HEADING = /^### (?:\d{4}-\d{2}-\d{2} )?(\d{2}:\d{2}) · /;
const ID_LINE = /^message_id `(.+)`$/;
const ALL = 'all, the store does not say which are new';

export const isChatNote = (path: string): boolean => path.startsWith(CHATS_FOLDER);

export type Row = Readonly<Record<string, unknown>>;

const idsIn = (rows: ReadonlyArray<Row>, field: string): ReadonlyArray<unknown> => rows.flatMap((row) => (Array.isArray(row[field]) ? row[field] : []));

// The first new message of a note, with the time of its heading. The messages of a note are in the order of their times.
const firstNewOf = (note: string, added: ReadonlySet<unknown>): string | undefined => {
  let time = '';
  for (const line of note.split(/\r?\n/)) {
    time = HEADING.exec(line)?.[1] ?? time;
    const id = ID_LINE.exec(line)?.[1];
    if (id !== undefined && added.has(id)) return `from ${time} on, first message_id \`${id}\``;
  }
  return undefined;
};

// Which messages of a changed note a run reads. To read one two times is better than to lose one, so when the program
// cannot tell, it is all of them. `isExact`: the ids tell.
export type ToRead = { readonly messages: string; readonly isExact: boolean };

export const UNKNOWN: ToRead = { messages: ALL, isExact: false };

// The rows of all sources, from the change files after the last closed run. A chat with a new name has rows under two paths,
// so each new id counts, whatever the path of its row.
export const rowsIn = (changeFiles: ReadonlyArray<string>): ReadonlyArray<Row> => changeFiles.flatMap((text) => text.split('\n').map((line) => jsonFieldsOf(line)));

export const messagesToRead = (note: string, path: string, rows: ReadonlyArray<Row>): ToRead => {
  const first = firstNewOf(note, new Set(idsIn(rows, 'new_message_ids')));
  if (first !== undefined) return { messages: first, isExact: true };
  const own = rows.filter((row) => row['path'] === path);
  const others = [...idsIn(own, 'edited_message_ids'), ...idsIn(own, 'removed_message_ids')];
  return others.length > 0 && idsIn(own, 'new_message_ids').length === 0 ? { messages: 'none is new, one changed or went', isExact: true } : UNKNOWN;
};
