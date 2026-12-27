import type { Met } from './met-people.ts';
import type { KeptRow, RowBook } from './row-book.ts';
import { fillRow, hasOwn, newRow } from './row-book.ts';

// Who is on the list of people: the persons with the most days of contact in the last 90 days.

export const MAX_PEOPLE_ROWS = 150;

export type PeopleChange = { readonly book: RowBook; readonly added: number; readonly left: number };
// `since`: the first day that counts.
export type Contacts = { readonly met: ReadonlyArray<Met>; readonly owners: ReadonlySet<string>; readonly since: string };

type Contact = { readonly address: string; readonly name: string; readonly nameDay: string; readonly days: ReadonlySet<string>; readonly written: boolean };
type Ranked = { readonly row: KeptRow; readonly days: number; readonly last: string; readonly isNew: boolean };

const domainOf = (address: string): string => address.slice(address.indexOf('@') + 1);

// One contact for each address, with the name of the newest day that has one.
const contactsOf = ({ met, since }: Contacts): ReadonlyMap<string, Contact> => {
  const contacts = new Map<string, Contact & { readonly days: Set<string> }>();
  for (const { address, name, day, written } of met) {
    if (day < since) continue;
    const known = contacts.get(address) ?? { address, name: '', nameDay: '', days: new Set<string>(), written: false };
    known.days.add(day);
    const isNewer = name !== '' && day >= known.nameDay;
    contacts.set(address, { ...known, ...(isNewer && { name, nameDay: day }), written: known.written || written });
  }
  return contacts;
};

const newestOf = (days: Iterable<string>): string =>
  Iterator.from(days)
    .toArray()
    .toSorted((one, other) => other.localeCompare(one))[0] ?? '';

const rankedRow = (row: KeptRow, contacts: ReadonlyMap<string, Contact>): Ranked => {
  const mine = row.keys.flatMap((key) => contacts.get(key) ?? []);
  const days = new Set(mine.flatMap((contact) => [...contact.days]));
  const last = newestOf([...days, row.last ?? '']);
  const name = mine.find((contact) => contact.name !== '')?.name ?? '';
  const known = fillRow(row, { Sure: hasOwn(row) ? 'you' : 'yes' });
  const named = name !== '' && (row.cells['Name'] ?? '') === '' ? fillRow(known, { Name: name }) : known;
  return { row: last === '' ? named : { ...named, last }, days: days.size, last, isNew: false };
};

const newPerson = ({ address, name, days }: Contact): Ranked => {
  const last = newestOf(days);
  return { row: { ...newRow({ Name: name, Addresses: address, Source: 'mail', Sure: 'yes' }), last }, days: days.size, last, isNew: true };
};

const byContact = (one: Ranked, other: Ranked): number => other.days - one.days || other.last.localeCompare(one.last);

// The list after the contacts of today. A row in which the owner wrote never leaves. A person that the owner took out does
// not come back. A person of another company comes in only when the owner wrote to them: so sales mail does not fill the list.
export const peopleAfter = (book: RowBook, contacts: Contacts): PeopleChange => {
  const byAddress = contactsOf(contacts);
  const companies = new Set([...contacts.owners].map((address) => domainOf(address)));
  const known = new Set([...book.gone, ...book.rows.flatMap(({ keys }) => keys)]);
  const come = byAddress
    .values()
    .filter(({ address, written }) => !known.has(address) && (written || companies.has(domainOf(address))))
    .toArray();
  const rows = book.rows.map((row) => rankedRow(row, byAddress));
  const free = MAX_PEOPLE_ROWS - rows.filter(({ row }) => hasOwn(row)).length;
  const others = [...rows.filter(({ row, last }) => !hasOwn(row) && last >= contacts.since), ...come.map((contact) => newPerson(contact))].toSorted(byContact);
  const stay = new Set(others.slice(0, Math.max(0, free)));
  const kept = rows.filter((ranked) => hasOwn(ranked.row) || stay.has(ranked));
  const added = stay
    .values()
    .filter(({ isNew }) => isNew)
    .toArray();
  return { book: { ...book, rows: [...kept, ...added].map(({ row }) => row) }, added: added.length, left: rows.length - kept.length };
};
