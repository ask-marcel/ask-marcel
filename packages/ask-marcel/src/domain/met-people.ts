import { jsonFieldsOf } from './utilities/json-fields.ts';
import { plainText } from './utilities/plain-text.ts';

// One day on which the owner had contact with one person: `written` when the owner wrote to them.
export type Met = { readonly address: string; readonly name: string; readonly day: string; readonly written: boolean };

// `owners`: the addresses from which the owner writes. They are no person of the list. `senders`: who wrote a mail that is
// in the store: a group or a mailing list does not write.
export type MailMet = { readonly owners: ReadonlySet<string>; readonly senders: ReadonlySet<string>; readonly met: ReadonlyArray<Met> };

export type Person = { readonly address: string; readonly name: string };
// `nameless`: how many people in To and Cc have no mail address.
type Mail = {
  readonly nameless: number;
  readonly direction: string;
  readonly day: string;
  readonly from: ReadonlyArray<Person>;
  readonly to: ReadonlyArray<Person>;
  readonly isJunk: boolean;
};
type Fields = Readonly<Record<string, unknown>>;

// A mail with more people than this is a mailing, not a contact.
export const MAX_PEOPLE = 10;
const ADDRESS = /^[^\s@<>;,|\p{C}]+@[^\s@<>;,|\p{C}]+$/u;
const LONGEST_ADDRESS = 254;
const LONGEST_NAME = 80;
// The first word of an address that no person reads: robots, notices, newsletters and desks that give each mail a number.
const ROBOTS = new Set([
  'mailer',
  'postmaster',
  'news',
  'notify',
  'alert',
  'alerts',
  'digest',
  'reply',
  'replies',
  'unsub',
  'helpdesk',
  'servicedesk',
  'support',
  'ticket',
  'tickets',
]);
// These words at any place, for example `calendar-notification`.
const NOTICES = new Set(['notification', 'notifications', 'bounce', 'bounces', 'unsubscribe']);
const NO_REPLY = ['noreply', 'donotreply', 'autoconfirm', 'autoreply', 'newsletter'];

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');
const listOf = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);

// The store writes the address in place of a name that Microsoft 365 does not give: then the name is not known.
export const personOf = (address: unknown, name: unknown): ReadonlyArray<Person> => {
  const known = textOf(address).normalize('NFC').toLowerCase();
  if (known.length > LONGEST_ADDRESS || !ADDRESS.test(known)) return [];
  const shown = plainText(textOf(name), LONGEST_NAME);
  return [{ address: known, name: shown.toLowerCase() === known ? '' : shown }];
};

// The names and the addresses of a field are two lists in the same order.
const peopleIn = (raw: Fields, field: string): ReadonlyArray<Person> => {
  const names = listOf(raw[field]);
  return listOf(raw[`${field}_emails`]).flatMap((address, at) => personOf(address, names[at]));
};

const mailOf = (line: string): Mail => {
  const raw = jsonFieldsOf(line);
  const to = [...peopleIn(raw, 'to'), ...peopleIn(raw, 'cc')];
  return {
    nameless: listOf(raw['to_emails']).length + listOf(raw['cc_emails']).length - to.length,
    direction: textOf(raw['direction']),
    day: textOf(raw['utc']).slice(0, 10),
    from: personOf(raw['from_email'], raw['from']),
    to,
    isJunk: raw['folder_role'] === 'junk',
  };
};

export const isPerson = ({ address }: Person): boolean => {
  const name = address.slice(0, address.indexOf('@'));
  const words = name.split(/[+_.-]/);
  if (ROBOTS.has(words[0] ?? '') || words.some((word) => NOTICES.has(word))) return false;
  const letters = name.replaceAll(/[-_.]/g, '');
  return NO_REPLY.every((word) => !letters.includes(word));
};

// A received mail counts only when it names the owner: else it came through a mailing list.
const metIn = (mail: Mail, owners: ReadonlySet<string>): ReadonlyArray<Met> => {
  const written = mail.direction === 'sent';
  if (!written && mail.to.every(({ address }) => !owners.has(address))) return [];
  const all = [...mail.from, ...mail.to];
  if (new Set(all.map(({ address }) => address)).size + mail.nameless > MAX_PEOPLE) return [];
  return all.filter((person) => !owners.has(person.address) && isPerson(person)).map((person) => ({ ...person, day: mail.day, written }));
};

// The contacts in the message index of the store (`Mailbox/_meta/messages.jsonl`). A draft is no contact, and junk is none.
export const metInMails = (text: string): MailMet => {
  const mails = text.split('\n').map((line) => mailOf(line));
  const owners = new Set(mails.filter(({ direction }) => direction === 'sent').flatMap(({ from }) => from.map(({ address }) => address)));
  const counted = mails.filter(({ direction, isJunk }) => (direction === 'sent' || direction === 'received') && !isJunk);
  const senders = new Set(counted.filter(({ direction }) => direction === 'received').flatMap(({ from }) => from.map(({ address }) => address)));
  return { owners, senders, met: counted.flatMap((mail) => metIn(mail, owners)) };
};
