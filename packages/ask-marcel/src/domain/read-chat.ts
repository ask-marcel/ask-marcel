import { keyOf } from './failed-part.ts';
import { oneLine } from './synced-source.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// A row of a change file (ask-marcel-office-sync `docs/change-file.md`) proves that the run read the chat: it holds a new or a changed
// message. The other rows can come without a read, for example when old notes go.
const READ_KINDS: ReadonlySet<unknown> = new Set(['added', 'updated']);

export const readChatsIn = (changeFile: string): ReadonlyArray<string> =>
  changeFile.split('\n').flatMap((line) => {
    const { source_kind: source, kind, chat_id: id } = jsonFieldsOf(line);
    return source === 'chats' && typeof id === 'string' && READ_KINDS.has(kind) ? id : [];
  });

// The rows have the id of the chat, and an older problem file only its name. So each chat of the `.sync-state.json` of the
// chats, with its id and the key of its problem row. Two chats can have one name.
export const chatIdsIn = (stateFile: string): ReadonlyArray<{ readonly id: string; readonly key: string }> =>
  Object.entries<unknown>(new Object(jsonFieldsOf(stateFile)['chats']) as Record<string, unknown>).map(([id, chat]) => {
    const { name } = new Object(chat) as { readonly name?: unknown };
    return { id, key: keyOf({ kind: 'chats', source: 'Chats', part: `chat ${oneLine(String(name))}` }) };
  });
