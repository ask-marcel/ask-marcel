import type { Met } from './met-people.ts';
import { peopleKeysOf } from './people-table.ts';
import type { Cells } from './sure-table.ts';
import type { KeptRow, RowBook } from './row-book.ts';
import { fillRow, hasOwn, isOwn, newRow } from './row-book.ts';

// Who is on the list of people: the persons with the most days of contact in the last 90 days.

export const MAX_PEOPLE_ROWS = 150;

export type PeopleChange = { readonly book: RowBook; readonly added: number; readonly left: number };
// `since`: the first day that counts.
export type Contacts = {
  readonly met: ReadonlyArray<Met>;
  readonly owners: ReadonlySet<string>;
  readonly since: string;
  // The addresses of the manager and of the reports of the owner: always on the list.
  readonly close: ReadonlyArray<string>;
  // The addresses that are no person of the list: a group, a mailing list, or another address of the owner.
  readonly nobody: ReadonlySet<string>;
};

type Contact = { readonly address: string; readonly name: string; readonly nameDay: string; readonly days: ReadonlySet<string>; readonly written: boolean };
type Ranked = { readonly row: KeptRow; readonly days: number; readonly last: string; readonly isNew: boolean; readonly isClose: boolean };

// The end of a text that nobody confirmed. It is never a fact in a mail or a document.
export const GUESS = '(guess)';

// `Sure` says the weakest: one guess in the row keeps it a guess, also when the owner wrote another cell.
export const sureOf = (row: KeptRow): KeptRow => {
  const isGuess = Object.entries(row.cells).some(([column, text]) => !isOwn(row, column) && text.endsWith(GUESS));
  const byWhom = hasOwn(row) ? 'you' : 'yes';
  return fillRow(row, { Sure: isGuess ? 'guess' : byWhom });
};

export const domainOf = (address: string): string => address.slice(address.indexOf('@') + 1);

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

const rankedRow = (row: KeptRow, contacts: ReadonlyMap<string, Contact>, close: ReadonlySet<string>): Ranked => {
  const mine = row.keys.flatMap((key) => contacts.get(key) ?? []);
  const days = new Set(mine.flatMap((contact) => [...contact.days]));
  const last = newestOf([...days, row.last ?? '']);
  const name = mine.find((contact) => contact.name !== '')?.name ?? '';
  const known = sureOf(row);
  const named = name !== '' && (row.cells['Name'] ?? '') === '' ? fillRow(known, { Name: name }) : known;
  return { row: last === '' ? named : { ...named, last }, days: days.size, last, isNew: false, isClose: row.keys.some((key) => close.has(key)) };
};

const newPerson = ({ address, name, days }: Contact, close: ReadonlySet<string>): Ranked => {
  const last = newestOf(days);
  return { row: { ...newRow({ Name: name, Addresses: address, Source: 'mail', Sure: 'yes' }), last }, days: days.size, last, isNew: true, isClose: close.has(address) };
};

const NO_FACTS: Cells = { Company: '', Role: '', Title: '', Manager: '', About: '', Source: 'mail' };

// The owner put another address in a line: then it can be another person, and what the program found on the old address goes
// out. The words of the owner stay.
export const withoutOldFacts = (book: RowBook): RowBook => ({
  ...book,
  rows: book.rows.map((row) => {
    const { sources = [], ...rest } = row;
    const now = peopleKeysOf(row.cells);
    return sources.every((source) => now.includes(source)) ? row : sureOf(fillRow(rest, NO_FACTS));
  }),
});

const byContact = (one: Ranked, other: Ranked): number => Number(other.isClose) - Number(one.isClose) || other.days - one.days || other.last.localeCompare(one.last);

// The list after the contacts of today. A row in which the owner wrote never leaves. A person that the owner took out does
// not come back. A person of another company comes in only when the owner wrote to them: so sales mail does not fill the list.
export const peopleAfter = (before: RowBook, contacts: Contacts): PeopleChange => {
  const book = withoutOldFacts(before);
  const [byAddress, close] = [contactsOf(contacts), new Set(contacts.close)];
  const companies = new Set([...contacts.owners].map((address) => domainOf(address)));
  const known = new Set([...book.gone, ...book.rows.flatMap(({ keys }) => keys)]);
  const isIn = ({ address, written }: Contact): boolean => close.has(address) || written || companies.has(domainOf(address));
  const silent = contacts.close.filter((address) => !byAddress.has(address)).map((address): Contact => ({ address, name: '', nameDay: '', days: new Set(), written: false }));
  const come = [...byAddress.values(), ...silent].filter((contact) => !known.has(contact.address) && !contacts.nobody.has(contact.address) && isIn(contact));
  const rows = book.rows.map((row) => rankedRow(row, byAddress, close));
  const free = MAX_PEOPLE_ROWS - rows.filter(({ row }) => hasOwn(row)).length;
  const others = [...rows.filter(({ row, last, isClose }) => !hasOwn(row) && (isClose || last >= contacts.since)), ...come.map((contact) => newPerson(contact, close))].toSorted(
    byContact
  );
  const stay = new Set(others.slice(0, Math.max(0, free)));
  const kept = rows.filter((ranked) => hasOwn(ranked.row) || stay.has(ranked));
  const added = stay
    .values()
    .filter(({ isNew }) => isNew)
    .toArray();
  return { book: { ...book, rows: [...kept, ...added].map(({ row }) => row) }, added: added.length, left: rows.length - kept.length };
};

// `found`: by the address that was asked. `nobody`: addresses.
export type Facts = { readonly found: ReadonlyMap<string, Cells>; readonly nobody: ReadonlySet<string> };

// The list with what Microsoft 365 says: title and manager of each person that was looked up. A row that is no person
// leaves, never one in which the owner wrote.
export const withFacts = (book: RowBook, { found, nobody }: Facts): RowBook => ({
  ...book,
  rows: withoutOldFacts(book)
    .rows.filter((row) => hasOwn(row) || row.keys.some((key) => !nobody.has(key)))
    .map((row) => {
      const address = peopleKeysOf(row.cells).find((key) => found.has(key));
      return address === undefined ? row : { ...fillRow(row, found.get(address) ?? {}), sources: [...new Set([...(row.sources ?? []), address])] };
    }),
});
