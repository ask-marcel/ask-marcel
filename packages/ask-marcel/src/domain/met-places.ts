import type { Met, Person } from './met-people.ts';
import { isPerson, MAX_PEOPLE, personOf } from './met-people.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// Whom the owner met in a meeting or wrote with in a chat: the files `_meta/people.jsonl` of the sync tool, one line for each
// meeting and each chat.

type Fields = Readonly<Record<string, unknown>>;
type Group = { readonly people: ReadonlyArray<Person>; readonly size: number };
type Meeting = Group & {
  readonly id: string;
  readonly seriesId: string;
  readonly isSeries: boolean;
  readonly start: string;
  readonly isCancelled: boolean;
  readonly response: string;
  readonly organizer: ReadonlyArray<Person>;
};
// `resources`: the addresses that were invited as a room. An older sync tool does not name them.
export type MeetingsMet = { readonly owners: ReadonlySet<string>; readonly met: ReadonlyArray<Met>; readonly resources: ReadonlySet<string> };

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');
const listOf = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);

// `size` counts a person with no address too.
const groupOf = (listed: ReadonlyArray<unknown>): Group => {
  const people = listed.map((one) => new Object(one) as Fields).flatMap(({ email, name }) => personOf(email, name));
  return { people, size: new Set(people.map(({ address }) => address)).size + listed.length - people.length };
};
const linesOf = (text: string): ReadonlyArray<Fields> => text.split('\n').map((line) => jsonFieldsOf(line));

const meetingOf = (raw: Fields): Meeting => {
  const organizer = [raw['organizer'] ?? []].flat();
  return {
    ...groupOf([...organizer, ...listOf(raw['attendees'])]),
    id: textOf(raw['event_id']),
    seriesId: textOf(raw['series_id']),
    isSeries: raw['series'] === true,
    start: textOf(raw['start']),
    isCancelled: raw['cancelled'] === true,
    response: textOf(raw['response']),
    organizer: groupOf(organizer).people,
  };
};
const dayOf = ({ start }: Meeting): string => start.slice(0, 10);

// The owner was there, as far as the calendar knows: they invited or accepted, and the meeting began.
const isMet = ({ start, isCancelled, response, size }: Meeting, now: string): boolean =>
  !isCancelled && start !== '' && start <= now && size <= MAX_PEOPLE && (response === 'organizer' || response === 'accepted');

const metOn = (people: ReadonlyArray<Person>, day: string, written: boolean, owners: ReadonlySet<string>): ReadonlyArray<Met> =>
  people.filter((person) => !owners.has(person.address) && isPerson(person)).map((person) => ({ ...person, day, written }));

// A meeting counts like a mail that the owner wrote. The last line of a meeting is the newest one. A series counts on its
// first day, and only when that day has no line of its own.
export const metInMeetings = (text: string, known: ReadonlySet<string>, now: string): MeetingsMet => {
  const byId = new Map(linesOf(text).map((raw) => [textOf(raw['event_id']), meetingOf(raw)]));
  const meetings = byId
    .values()
    .filter(({ id }) => id !== '')
    .toArray();
  const own = meetings.filter(({ response }) => response === 'organizer').flatMap(({ organizer }) => organizer.map(({ address }) => address));
  const owners = new Set([...known, ...own]);
  const dates = new Set(meetings.filter(({ isSeries }) => !isSeries).map((meeting) => `${dayOf(meeting)} ${meeting.seriesId}`));
  const held = meetings.filter((meeting) => isMet(meeting, now) && !(meeting.isSeries && dates.has(`${dayOf(meeting)} ${meeting.id}`)));
  const resources = new Set(linesOf(text).flatMap((raw) => groupOf(listOf(raw['rooms'])).people.map(({ address }) => address)));
  return { owners, resources, met: held.flatMap((meeting) => metOn(meeting.people, dayOf(meeting), true, owners)) };
};

// The file names the other people of the chat, not who wrote: so a chat alone is no proof that the owner wrote to a person.
export const metInChats = (text: string, owners: ReadonlySet<string>): ReadonlyArray<Met> => {
  const byId = new Map(linesOf(text).map((raw) => [textOf(raw['chat_id']), raw]));
  return [...byId].flatMap(([id, raw]) => {
    const { people, size } = groupOf(listOf(raw['members']));
    if (id === '' || size >= MAX_PEOPLE) return [];
    return listOf(raw['days'])
      .map((day) => textOf(day))
      .filter((day) => day !== '')
      .flatMap((day) => metOn(people, day, false, owners));
  });
};
