import type { Item } from './items.ts';
import type { IndexedMessage } from './message-index.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// The proof of a reply by mail: a close that says "the owner replied" needs a sent mail of the owner after the ask.
// A draft is no proof. ask-marcel-office-sync writes one note for each thread, so the note of a message names its thread.

// The messages of the store, and the note of the thread of each conversation id.
export type MailIndex = { readonly messages: ReadonlyArray<IndexedMessage>; readonly notes: ReadonlyMap<string, string> };

// The note of the thread of each conversation id, from the thread list of ask-marcel-office-sync (`Mailbox/_meta/threads.jsonl`, see
// `ThreadRow` in ask-marcel-office-sync `src/domain/mail-meta.ts`). One thread can hold more than one conversation.
export const notesByConversation = (text: string): ReadonlyMap<string, string> =>
  new Map(
    text.split('\n').flatMap((line): ReadonlyArray<readonly [string, string]> => {
      const { file, conversation_ids: conversations } = jsonFieldsOf(line);
      if (typeof file !== 'string' || !Array.isArray(conversations)) return [];
      return conversations.map((id) => [String(id), `Mailbox/${file}`]);
    })
  );

type Ask = { readonly note: string | undefined; readonly at: string };

const isAfter = (time: string, other: string): boolean => Date.parse(time) > Date.parse(other);
const newestOf = (times: ReadonlyArray<string>): string | undefined => times.toSorted((one, other) => Date.parse(one) - Date.parse(other)).at(-1);

// The ask of an item: the mail of its `message` key. With only a conversation, the newest mail that the thread
// received before the item. With no such mail, the start of the item.
const askOf = (item: Item, { messages, notes }: MailIndex): Ask => {
  const named = messages.find((message) => message.key === item.keys.message);
  if (named !== undefined) return { note: named.note, at: named.utc };
  const note = notes.get(item.keys.thread ?? '');
  const received = messages.filter((message) => message.note === note && message.direction === 'received' && !isAfter(message.utc, item.since));
  return { note, at: newestOf(received.map((message) => message.utc)) ?? item.since };
};

const NEXT = 'A draft is no proof. For a mail sent after the last collect, run collect and changes again, then close the item';

// Gives the reason why the index does not prove the reply, or undefined when it does. `sent`: the sent mail that the
// run named, for an answer in a different thread. With no index, no reply is proved.
export const replyProblem = (item: Item, sent: string | undefined, mail: MailIndex | undefined): string | undefined => {
  if (mail === undefined) return `item ${item.id}: the message index of the store was not read`;
  const ask = askOf(item, mail);
  const replies = mail.messages.filter((message) => message.direction === 'sent' && isAfter(message.utc, ask.at));
  if (sent !== undefined) return replies.some((message) => message.key === sent) ? undefined : `item ${item.id}: sent names no sent mail after ${ask.at}. ${NEXT}`;
  if (ask.note === undefined) return `item ${item.id}: the store has no mail thread for its keys. Give the id of the sent mail in sent, or close it by chat or other`;
  return replies.some((message) => message.note === ask.note) ? undefined : `item ${item.id}: no sent mail in its thread after ${ask.at}. ${NEXT}`;
};
