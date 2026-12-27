import { dayBefore } from './calendar-day.ts';
import type { KeptRow } from './row-book.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// Which persons of the company the program looks up today, and what it remembers of it. A person is looked up when they
// are new, and then about one time a week, a part of the list each day: never more than 40 look-ups on one day.

export const MAX_LOOKUPS = 40;
const WEEK = 7;
// After this time, an address that was nobody can be somebody.
const NOBODY_DAYS = 90;

export type LookupBook = {
  // The look-ups of the last day that had some.
  readonly day: string;
  readonly count: number;
  // The last look-up of each row, by its number, and of the owner with their manager and reports.
  readonly looked: Readonly<Record<string, string>>;
  readonly ownerDay: string;
  readonly owner: string;
  // The addresses of the manager and the reports: they are always on the list.
  readonly close: ReadonlyArray<string>;
  // The other addresses of the owner.
  readonly mine: ReadonlyArray<string>;
  // The addresses that Microsoft 365 does not know, with the day of the look-up.
  readonly nobody: Readonly<Record<string, string>>;
};

export const NO_LOOKUPS: LookupBook = { day: '', count: 0, looked: {}, ownerDay: '', owner: '', close: [], mine: [], nobody: {} };
const VERSION = 1;

type Fields = Readonly<Record<string, unknown>>;
const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');
const listOf = (value: unknown): ReadonlyArray<string> => (Array.isArray(value) ? value.map(String) : []);
const daysOf = (value: unknown): Readonly<Record<string, string>> =>
  Object.fromEntries(Object.entries(new Object(value) as Fields).flatMap(([key, day]) => (typeof day === 'string' ? [[key, day]] : [])));

// A file that cannot be read costs only new look-ups, so it is no error.
export const parseLookups = (text: string): LookupBook => {
  const { version, day, count, looked, ownerDay, owner, close, mine, nobody } = jsonFieldsOf(text);
  if (version !== VERSION) return NO_LOOKUPS;
  return {
    day: textOf(day),
    count: typeof count === 'number' ? count : 0,
    looked: daysOf(looked),
    ownerDay: textOf(ownerDay),
    owner: textOf(owner),
    close: listOf(close),
    mine: listOf(mine),
    nobody: daysOf(nobody),
  };
};
export const renderLookups = (book: LookupBook): string => `${JSON.stringify({ version: VERSION, ...book }, undefined, 2)}\n`;

export const roomOn = (book: LookupBook, now: Date): number => Math.max(0, MAX_LOOKUPS - (book.day === dayBefore(now, 0) ? book.count : 0));
export const isOwnerDue = (book: LookupBook, now: Date): boolean => book.ownerDay <= dayBefore(now, WEEK);
const unknownOn = (book: LookupBook, now: Date): ReadonlyArray<string> => Object.keys(book.nobody).filter((address) => (book.nobody[address] ?? '') > dayBefore(now, NOBODY_DAYS));
// The addresses that are no person of the list. An address that writes mails is somebody, also when Microsoft 365 does not
// know it: an older address of a colleague, for example.
export const nobodyOn = (book: LookupBook, senders: ReadonlySet<string>, now: Date): ReadonlySet<string> =>
  new Set([...book.mine, ...unknownOn(book, now).filter((address) => !senders.has(address))]);

const onlyOf = (days: Readonly<Record<string, string>>, keys: ReadonlySet<string>): Readonly<Record<string, string>> =>
  Object.fromEntries(Object.entries(days).filter(([key]) => keys.has(key)));

// Only what still has a row, or is still nobody: so the file does not grow with no stop.
export const trimmed = (book: LookupBook, rows: ReadonlyArray<KeptRow>, now: Date): LookupBook => {
  const [there, nobody] = [new Set(rows.map(({ nr }) => String(nr))), new Set(unknownOn(book, now))];
  return { ...book, looked: onlyOf(book.looked, there), nobody: onlyOf(book.nobody, nobody) };
};

// The day of a look-up that is due again tomorrow.
export const againTomorrow = (now: Date): string => dayBefore(now, WEEK - 1);

export type Lookup = { readonly nr: number; readonly address: string };

// The persons to look up now: first the new ones, in the order of the list, then the oldest look-ups, a seventh of the list.
export const dueLookups = (rows: ReadonlyArray<KeptRow>, companies: ReadonlySet<string>, book: LookupBook, now: Date): ReadonlyArray<Lookup> => {
  const addressIn = (keys: ReadonlyArray<string>): string => keys.findLast((key) => companies.has(key.slice(key.indexOf('@') + 1))) ?? '';
  const people = rows.map(({ nr, keys }) => ({ nr, address: addressIn(keys), day: book.looked[nr] ?? '' })).filter(({ address }) => address !== '');
  const old = people.filter(({ day }) => day !== '' && day <= dayBefore(now, WEEK)).toSorted((one, other) => one.day.localeCompare(other.day));
  return [...people.filter(({ day }) => day === ''), ...old.slice(0, Math.ceil(people.length / WEEK))].map(({ nr, address }) => ({ nr, address }));
};
