import { dayBefore } from './calendar-day.ts';
import { peopleKeysOf } from './people-table.ts';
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
  // The last look-up of each address, and of the owner with their manager and reports.
  readonly looked: Readonly<Record<string, string>>;
  readonly ownerDay: string;
  readonly owner: string;
  // The addresses of the manager and the reports: they are always on the list.
  readonly close: ReadonlyArray<string>;
  // The other addresses of the owner.
  readonly mine: ReadonlyArray<string>;
  // The addresses that Microsoft 365 did not know one time, with that day. A busy moment can give this answer too.
  readonly doubt: Readonly<Record<string, string>>;
  // The addresses that it did not know on two days, with the second one.
  readonly nobody: Readonly<Record<string, string>>;
  // The addresses that are a group or a meeting room, with the day on which Microsoft 365 said so.
  readonly things: Readonly<Record<string, string>>;
  // The last time that an unknown address was looked for in the groups.
  readonly grouped: Readonly<Record<string, string>>;
  // The rooms of the company, and the day of this list.
  readonly rooms: ReadonlyArray<string>;
  readonly roomsDay: string;
};

export const NO_LOOKUPS: LookupBook = {
  day: '',
  count: 0,
  looked: {},
  ownerDay: '',
  owner: '',
  close: [],
  mine: [],
  doubt: {},
  nobody: {},
  things: {},
  grouped: {},
  rooms: [],
  roomsDay: '',
};
const VERSION = 1;

type Fields = Readonly<Record<string, unknown>>;
const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');
const listOf = (value: unknown): ReadonlyArray<string> => (Array.isArray(value) ? value.map(String) : []);
const daysOf = (value: unknown): Readonly<Record<string, string>> =>
  Object.fromEntries(Object.entries(new Object(value) as Fields).flatMap(([key, day]) => (typeof day === 'string' ? [[key, day]] : [])));

// A file that cannot be read costs only new look-ups, so it is no error.
export const parseLookups = (text: string): LookupBook => {
  const { version, day, count, looked, ownerDay, owner, close, mine, doubt, nobody, things, grouped, rooms, roomsDay } = jsonFieldsOf(text);
  if (version !== VERSION) return NO_LOOKUPS;
  return {
    day: textOf(day),
    count: typeof count === 'number' ? count : 0,
    looked: daysOf(looked),
    ownerDay: textOf(ownerDay),
    owner: textOf(owner),
    close: listOf(close),
    mine: listOf(mine),
    doubt: daysOf(doubt),
    nobody: daysOf(nobody),
    things: daysOf(things),
    grouped: daysOf(grouped),
    rooms: listOf(rooms),
    roomsDay: textOf(roomsDay),
  };
};
export const renderLookups = (book: LookupBook): string => `${JSON.stringify({ version: VERSION, ...book }, undefined, 2)}\n`;

export const roomOn = (book: LookupBook, now: Date): number => Math.max(0, MAX_LOOKUPS - (book.day === dayBefore(now, 0) ? book.count : 0));
export const isOwnerDue = (book: LookupBook, now: Date): boolean => book.ownerDay <= dayBefore(now, WEEK);
const freshOf = (days: Readonly<Record<string, string>>, now: Date): ReadonlyArray<string> =>
  Object.keys(days).filter((address) => (days[address] ?? '') > dayBefore(now, NOBODY_DAYS));
// The addresses that Microsoft 365 did not know, one time or more.
export const unknownIn365 = (book: LookupBook): ReadonlySet<string> => new Set([...Object.keys(book.doubt), ...Object.keys(book.nobody)]);
// The addresses that are no person of the list. An address that writes mails is somebody, also when Microsoft 365 does not
// know it: an older address of a colleague, for example. Not so a room or a group. The manager and the reports are always somebody.
export const nobodyOn = (book: LookupBook, senders: ReadonlySet<string>, now: Date): ReadonlySet<string> =>
  new Set([
    ...book.mine,
    ...[...freshOf(book.nobody, now).filter((address) => !senders.has(address)), ...freshOf(book.things, now), ...book.rooms].filter((address) => !book.close.includes(address)),
  ]);

const onlyOf = (days: Readonly<Record<string, string>>, keys: ReadonlySet<string>): Readonly<Record<string, string>> =>
  Object.fromEntries(Object.entries(days).filter(([key]) => keys.has(key)));

// Only what still has a row, or is still nobody: so the file does not grow with no stop.
export const trimmed = (book: LookupBook, rows: ReadonlyArray<KeptRow>, now: Date): LookupBook => {
  const there = new Set(rows.flatMap(({ cells }) => peopleKeysOf(cells)));
  return {
    ...book,
    looked: onlyOf(book.looked, there),
    doubt: onlyOf(book.doubt, there),
    nobody: onlyOf(book.nobody, new Set(freshOf(book.nobody, now))),
    things: onlyOf(book.things, new Set(freshOf(book.things, now))),
    grouped: onlyOf(book.grouped, there),
  };
};

// The day of a look-up that is due again tomorrow.
export const againTomorrow = (now: Date): string => dayBefore(now, WEEK - 1);

const without = (days: Readonly<Record<string, string>>, address: string): Readonly<Record<string, string>> =>
  Object.fromEntries(Object.entries(days).filter(([key]) => key !== address));

// Tomorrow again, but behind the new persons: one address that always fails stops nobody.
export const failedIn = (book: LookupBook, address: string, now: Date): LookupBook => ({ ...book, looked: { ...book.looked, [address]: againTomorrow(now) } });
// Microsoft 365 knows the address, or it does not: the second time on another day, the address is nobody.
export const knownIn = (book: LookupBook, address: string, now: Date): LookupBook => ({
  ...book,
  looked: { ...book.looked, [address]: dayBefore(now, 0) },
  doubt: without(book.doubt, address),
});
export const unknownIn = (book: LookupBook, address: string, now: Date): LookupBook => {
  const [today, first] = [dayBefore(now, 0), book.doubt[address] ?? ''];
  if (first !== '' && first < today) return { ...knownIn(book, address, now), nobody: { ...book.nobody, [address]: today } };
  return { ...failedIn(book, address, now), doubt: { ...book.doubt, [address]: today } };
};

// Those of the addresses that are a group or a room.
export const thingsIn = (book: LookupBook, addresses: ReadonlyArray<string>, found: ReadonlySet<string>, now: Date): LookupBook => ({
  ...book,
  things: { ...book.things, ...Object.fromEntries(addresses.filter((address) => found.has(address)).map((address) => [address, dayBefore(now, 0)])) },
});
// The unknown addresses to look for in the groups: one time a week.
export const unknownToGroups = (book: LookupBook, addresses: ReadonlyArray<string>, now: Date): ReadonlyArray<string> => {
  const unknown = unknownIn365(book);
  return addresses.filter((address) => unknown.has(address) && book.things[address] === undefined && (book.grouped[address] ?? '') <= dayBefore(now, WEEK));
};
export const groupsAsked = (book: LookupBook, addresses: ReadonlyArray<string>, isAnswered: boolean, now: Date): LookupBook => {
  const day = isAnswered ? dayBefore(now, 0) : againTomorrow(now);
  return { ...book, grouped: { ...book.grouped, ...Object.fromEntries(addresses.map((address) => [address, day])) } };
};

// The rooms are asked at most one time a day: when a line is in doubt, or when the list is a week old.
export const isRoomsDue = (book: LookupBook, isOpen: boolean, now: Date): boolean =>
  isOpen ? book.roomsDay < dayBefore(now, 0) : book.rooms.length > 0 && book.roomsDay <= dayBefore(now, WEEK);
// A list that is not whole only adds rooms.
export const roomsIn = (book: LookupBook, rooms: ReadonlyArray<string>, isWhole: boolean, now: Date): LookupBook => ({
  ...book,
  rooms: isWhole ? rooms : [...new Set([...book.rooms, ...rooms])],
  roomsDay: dayBefore(now, 0),
});

// The addresses to look up now: first the new ones, in the order of the list, then the oldest look-ups, a seventh of the list.
export const dueLookups = (rows: ReadonlyArray<KeptRow>, companies: ReadonlySet<string>, book: LookupBook, now: Date): ReadonlyArray<string> => {
  // With two addresses of the company in one line, one that Microsoft 365 did not know leaves the place to the other.
  const addressIn = (keys: ReadonlyArray<string>): string => {
    const ours = keys.filter((key) => companies.has(key.slice(key.indexOf('@') + 1)));
    return ours.findLast((key) => book.doubt[key] === undefined && book.nobody[key] === undefined) ?? ours.at(-1) ?? '';
  };
  const people = rows
    .map(({ cells }) => addressIn(peopleKeysOf(cells)))
    .filter((address) => address !== '')
    .map((address) => ({ address, day: book.looked[address] ?? '' }));
  const old = people.filter(({ day }) => day !== '' && day <= dayBefore(now, WEEK)).toSorted((one, other) => one.day.localeCompare(other.day));
  return [...people.filter(({ day }) => day === ''), ...old.slice(0, Math.ceil(people.length / WEEK))].map(({ address }) => address);
};
