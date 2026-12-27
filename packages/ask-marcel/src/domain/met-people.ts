import { jsonFieldsOf } from './utilities/json-fields.ts';

// One day on which the owner had contact with one person: `written` when the owner wrote to them.
export type Met = { readonly address: string; readonly name: string; readonly day: string; readonly written: boolean };

// `owners`: the addresses from which the owner writes. They are no person of the list.
export type MailMet = { readonly owners: ReadonlySet<string>; readonly met: ReadonlyArray<Met> };

type Person = { readonly address: string; readonly name: string };
type Mail = { readonly direction: string; readonly day: string; readonly from: ReadonlyArray<Person>; readonly to: ReadonlyArray<Person>; readonly isJunk: boolean };
type Fields = Readonly<Record<string, unknown>>;

// A mail with more people than this is a mailing, not a contact.
const MAX_PEOPLE = 10;
const ADDRESS = /^[^\s@<>;,]+@[^\s@<>;,]+$/;
// The first part of an address that no person reads: robots, notices and newsletters.
const ROBOTS = new Set([
  'mailer-daemon',
  'postmaster',
  'bounce',
  'bounces',
  'newsletter',
  'newsletters',
  'news',
  'notification',
  'notifications',
  'notify',
  'alert',
  'alerts',
  'digest',
]);
const NO_REPLY = ['noreply', 'donotreply'];

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');
const listOf = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);

// The store writes the address in place of a name that Microsoft 365 does not give: then the name is not known.
const personOf = (address: unknown, name: unknown): ReadonlyArray<Person> => {
  const known = textOf(address).normalize('NFC').toLowerCase();
  if (!ADDRESS.test(known)) return [];
  return [{ address: known, name: textOf(name).toLowerCase() === known ? '' : textOf(name) }];
};

// The names and the addresses of a field are two lists in the same order.
const peopleIn = (raw: Fields, field: string): ReadonlyArray<Person> => {
  const names = listOf(raw[field]);
  return listOf(raw[`${field}_emails`]).flatMap((address, at) => personOf(address, names[at]));
};

const mailOf = (line: string): Mail => {
  const raw = jsonFieldsOf(line);
  return {
    direction: textOf(raw['direction']),
    day: textOf(raw['utc']).slice(0, 10),
    from: personOf(raw['from_email'], raw['from']),
    to: [...peopleIn(raw, 'to'), ...peopleIn(raw, 'cc')],
    isJunk: raw['folder_role'] === 'junk',
  };
};

const isPerson = ({ address }: Person): boolean => {
  const name = address.slice(0, address.indexOf('@'));
  if (ROBOTS.has(name.split(/[+_.]/, 1)[0] ?? '')) return false;
  const letters = name.replaceAll(/[-_.]/g, '');
  return NO_REPLY.every((word) => !letters.includes(word));
};

// A received mail counts only when it names the owner: else it came through a mailing list.
const metIn = (mail: Mail, owners: ReadonlySet<string>): ReadonlyArray<Met> => {
  const written = mail.direction === 'sent';
  if (!written && mail.to.every(({ address }) => !owners.has(address))) return [];
  const all = [...mail.from, ...mail.to];
  if (new Set(all.map(({ address }) => address)).size > MAX_PEOPLE) return [];
  return all.filter((person) => !owners.has(person.address) && isPerson(person)).map((person) => ({ ...person, day: mail.day, written }));
};

// The contacts in the message index of the store (`Mailbox/_meta/messages.jsonl`). A draft is no contact, and junk is none.
export const metInMails = (text: string): MailMet => {
  const mails = text.split('\n').map((line) => mailOf(line));
  const owners = new Set(mails.filter(({ direction }) => direction === 'sent').flatMap(({ from }) => from.map(({ address }) => address)));
  const counted = mails.filter(({ direction, isJunk }) => (direction === 'sent' || direction === 'received') && !isJunk);
  return { owners, met: counted.flatMap((mail) => metIn(mail, owners)) };
};
