import type { MovedMessage } from './move-list.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// A mail that came in a thread after the collect: the move of that thread was planned with less than the owner sees
// now, so the thread stays in its folder. `ask-marcel-office-read list-mail-messages` reads `/me/messages`: all the
// folders.

const MAX_MAILS = 1000;

type Mail = { readonly conversationId: unknown; readonly key: unknown; readonly receivedAt: number; readonly isDraft: boolean };

export type MailList = { readonly kind: 'mails'; readonly mails: ReadonlyArray<Mail> } | { readonly kind: 'unreadable'; readonly reason: string };

// The arguments of `ask-marcel-office-read`: each mail received since the start of the collect.
export const mailListArguments = (collectStartedAt: string): ReadonlyArray<string> => [
  'list-mail-messages',
  `--filter=receivedDateTime ge ${collectStartedAt}`,
  '--select=conversationId,internetMessageId,receivedDateTime,isDraft',
  `--top=${MAX_MAILS}`,
  '--output=json',
];

export const unreadableMails = (message: string): MailList => ({ kind: 'unreadable', reason: `the new mails cannot be read: ${message}` });

type Fields = Readonly<Record<string, unknown>>;

const fieldsOf = (value: unknown): Fields => new Object(value) as Fields;

const mailOf = (value: unknown): Mail => {
  const { conversationId, internetMessageId, receivedDateTime, isDraft } = fieldsOf(value);
  return { conversationId, key: internetMessageId, receivedAt: Date.parse(String(receivedDateTime)), isDraft: isDraft === true };
};

export const readMailList = (text: string): MailList => {
  const answer = jsonFieldsOf(text);
  const data = fieldsOf(answer['data']);
  // More mails than one page: the code does not read the next pages, so it cannot check a thread.
  if (answer['nextLink'] !== undefined || data['@odata.nextLink'] !== undefined)
    return { kind: 'unreadable', reason: 'more than 1,000 mails came after the collect: run collect again' };
  if (answer['ok'] === true && Array.isArray(data['value'])) return { kind: 'mails', mails: data['value'].map((mail) => mailOf(mail)) };
  return unreadableMails(typeof answer['error'] === 'string' ? answer['error'] : 'no list');
};

// A time that the code cannot read is after each time: the thread stays.
const isAfter = (time: number, last: number): boolean => Number.isNaN(time) || time > last;

type Move = { readonly thread: string | null; readonly last: string | null; readonly messages: ReadonlyArray<MovedMessage> };

// Why a thread must stay in its folder, or undefined when it can move. `notes`: the note of the thread of each
// conversation id. A draft is not news, and a mail of the store is not newer. A mail with no time is newer.
export const stayReason = (move: Move, list: MailList, notes: ReadonlyMap<string, string>): string | undefined => {
  const conversations = new Set([...notes].filter(([, note]) => note === move.thread).map(([id]) => id));
  if (conversations.size === 0) return 'the store has no conversation id of this thread';
  if (list.kind === 'unreadable') return list.reason;
  const keys = new Set(move.messages.map((message) => message.key));
  const last = Date.parse(move.last ?? '');
  const newer = list.mails.some((mail) => conversations.has(String(mail.conversationId)) && !mail.isDraft && !keys.has(String(mail.key)) && isAfter(mail.receivedAt, last));
  return newer ? 'a newer mail came in this thread' : undefined;
};
