import { jsonFieldsOf } from './utilities/json-fields.ts';

// A received mail of the message index of the store, by its key: enough to read its text and to know who sent it.
// `from` is the address. The name beside it is what the sender chose, and proves nothing.
export type NamedMail = { readonly key: string; readonly messageId: string; readonly from: string; readonly day: string; readonly note: string; readonly position: number };

type Fields = Readonly<Record<string, unknown>>;
const textIn = (raw: Fields, field: string): string => (typeof raw[field] === 'string' ? raw[field] : '');

const mailOf = (raw: Fields): NamedMail => ({
  key: textIn(raw, 'internet_message_id') || textIn(raw, 'message_id'),
  messageId: textIn(raw, 'message_id'),
  from: textIn(raw, 'from_email').normalize('NFC').toLowerCase(),
  day: textIn(raw, 'utc').slice(0, 10),
  note: textIn(raw, 'note'),
  position: Number.parseInt(textIn(raw, 'position'), 10),
});

export const namedMails = (index: string, keys: ReadonlySet<string>): ReadonlyArray<NamedMail> =>
  index
    .split('\n')
    .map((line) => jsonFieldsOf(line))
    .filter((raw) => raw['direction'] === 'received' && raw['folder_role'] !== 'junk')
    .map((raw) => mailOf(raw))
    .filter(({ key }) => keys.has(key));
