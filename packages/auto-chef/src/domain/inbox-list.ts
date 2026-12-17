import { isInboxFolder } from './folder-rules.ts';
import type { IndexedMessage } from './message-index.ts';
import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `<run>/inbox.json`: the Inbox threads of the store at the end of the collect of the run. `changes` writes it, the
// agent sorts each thread of it, and `plan` checks the clean-up counts against it. A sync of the store after the
// collect does not change it, so the check does not move during the run.

export type InboxThread = { readonly note: string; readonly subject: string; readonly last: string };
export type InboxList = { readonly at: string; readonly folders: ReadonlyArray<string>; readonly threads: ReadonlyArray<InboxThread> };

// A thread is one thread note; a message with no note is a thread of its own, by its key.
export const threadOf = (message: IndexedMessage): string => (message.note === '' ? message.key : message.note);

export const inboxListOf = (messages: ReadonlyArray<IndexedMessage>, folders: ReadonlyArray<string>, at: string): InboxList => {
  type Thread = { readonly newest: IndexedMessage; readonly inInbox: boolean };
  const threads = new Map<string, Thread>();
  for (const message of messages) {
    const id = threadOf(message);
    const known = threads.get(id);
    const inInbox = (known?.inInbox ?? false) || isInboxFolder(folders, message.folder);
    const newest = known === undefined || Date.parse(message.utc) > Date.parse(known.newest.utc) ? message : known.newest;
    threads.set(id, { newest, inInbox });
  }
  const inbox = [...threads]
    .filter(([, thread]) => thread.inInbox)
    .map(([note, thread]) => ({ note, subject: thread.newest.subject, last: thread.newest.utc }))
    .toSorted((a, b) => Date.parse(b.last) - Date.parse(a.last));
  return { at, folders, threads: inbox };
};

export const inboxListText = (list: InboxList): string => `${JSON.stringify(list, undefined, 2)}\n`;

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');
const isTextList = (value: unknown): value is ReadonlyArray<string> => Array.isArray(value) && value.every((one) => typeof one === 'string');

const threadFrom = (value: unknown): InboxThread | undefined => {
  const fields = (typeof value === 'object' && value !== null ? value : {}) as Readonly<Record<string, unknown>>;
  return typeof fields['note'] === 'string' ? { note: fields['note'], subject: textOf(fields['subject']), last: textOf(fields['last']) } : undefined;
};

// The list of a file, or undefined when the file is not an Inbox list.
export const parseInboxList = (text: string): InboxList | undefined => {
  const { at, folders, threads } = jsonFieldsOf(text);
  if (!isTime(at) || !isTextList(folders) || !Array.isArray(threads)) return undefined;
  const read = threads.map((one: unknown) => threadFrom(one));
  return read.every((one) => one !== undefined) ? { at, folders, threads: read } : undefined;
};
