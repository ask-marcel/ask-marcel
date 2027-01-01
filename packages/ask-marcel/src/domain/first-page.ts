import { isNear, nearDay } from './deadline.ts';
import type { Item } from './items.ts';
import { readerWords } from './reader-words.ts';
import type { Result } from './result.ts';
import { err, ok } from './result.ts';

// The rows of the first page as the agent chose them (`firstPage` of the plan text). The program checks the numbers and the
// sizes. If the choice is a good one, only the text of the skill can ask.

export type PageRow = { readonly id: number; readonly text?: string; readonly advice?: string };
// One row for each chat: a private chat and a group chat with the same person are two.
// `cut`: the items of the chat that the program left out of a long row (`team-rows.ts`). The agent cannot give it.
export type TeamRow = { readonly who: string; readonly chat?: string; readonly ids: ReadonlyArray<number>; readonly text?: string; readonly cut?: ReadonlyArray<number> };
export type FirstPage = {
  readonly now: ReadonlyArray<PageRow>;
  readonly decide: ReadonlyArray<PageRow>;
  readonly notes: ReadonlyArray<PageRow>;
  readonly team: ReadonlyArray<TeamRow>;
  // The near deadlines of Now that the program adds under the other rows (`week-file.ts`). The agent cannot give them.
  readonly alsoNear?: ReadonlyArray<PageRow>;
};
export type PageSection = Exclude<keyof FirstPage, 'alsoNear'>;
type Limit = { readonly rows: number; readonly words: number };

export const PAGE_WORDS = 700;
export const LIMITS: Readonly<Record<PageSection, Limit>> = {
  now: { rows: 7, words: 25 },
  decide: { rows: 10, words: 35 },
  notes: { rows: 5, words: 25 },
  team: { rows: 7, words: 25 },
};
const SECTIONS = ['now', 'decide', 'notes', 'team'] as const;

type Fields = Readonly<Record<string, unknown>>;
type Checks = Readonly<Record<string, (value: unknown) => boolean>>;
type Problem = { readonly message: string };

const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const isId = (value: unknown): boolean => typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
const isText = (value: unknown): boolean => typeof value === 'string' && value.trim() !== '';
const isMaybeText = (value: unknown): boolean => value === undefined || isText(value);
const isIds = (value: unknown): boolean => Array.isArray(value) && value.length > 0 && value.every((id) => isId(id));

// A field that the page does not have refuses the file: a wrong name would else drop a text in silence.
const isRowOf = (value: unknown, checks: Checks): boolean =>
  isFields(value) && Object.keys(value).every((name) => Object.hasOwn(checks, name)) && Object.entries(checks).every(([name, check]) => check(value[name]));

const ROW: Checks = { id: isId, text: isMaybeText };
const FORMS: Readonly<Record<PageSection, Checks>> = {
  now: ROW,
  decide: { ...ROW, advice: isMaybeText },
  notes: ROW,
  team: { who: isText, chat: isMaybeText, ids: isIds, text: isMaybeText },
};
const listChecks = Object.fromEntries(
  SECTIONS.map((name) => [name, (value: unknown): boolean => value === undefined || (Array.isArray(value) && value.every((row) => isRowOf(row, FORMS[name])))])
);

const nullNamesOf = (row: unknown): ReadonlyArray<string> => (isFields(row) ? Object.keys(row).filter((name) => row[name] === null) : []);
const adviceOn = (checks: Checks, name: string): string => {
  if (!Object.hasOwn(checks, name)) return 'this row has no such field, leave it out';
  return checks[name]?.(undefined) ? 'give it a text, or leave the field out' : 'the row needs it';
};

export const isFirstPageForm = (value: unknown): boolean => isRowOf(value, listChecks);

// The fields of the rows that are null, in words, or undefined. An agent writes null for a chat that it does not know.
export const nullFieldsIn = (value: unknown): string | undefined => {
  if (!isFields(value)) return undefined;
  const faults = SECTIONS.flatMap((section) => {
    const rows: unknown = value[section];
    if (!Array.isArray(rows)) return [];
    return rows.flatMap((row: unknown, at) => nullNamesOf(row).map((name) => `${name} is null in row ${at + 1} of ${section}: ${adviceOn(FORMS[section], name)}`));
  });
  return faults.length === 0 ? undefined : faults.join('. ');
};

export const NO_ROWS: FirstPage = { now: [], decide: [], notes: [], team: [] };
export const firstPageOf = (value: unknown): FirstPage => ({ ...NO_ROWS, ...(value as Partial<FirstPage>) });

export const idsOf = (page: FirstPage): ReadonlyArray<number> => [
  ...[...page.now, ...(page.alsoNear ?? []), ...page.decide, ...page.notes].map((row) => row.id),
  ...page.team.flatMap((row) => row.ids),
];

const namesOf = (ids: ReadonlyArray<number>): string => ids.map((id) => `#${id}`).join(', ');
const lineFor = (ids: ReadonlyArray<number>, problem: string): ReadonlyArray<string> => (ids.length === 0 ? [] : [`${namesOf([...new Set(ids)])} ${problem}`]);

// The same chat in two rows. A row with no chat is the same as each row with its name.
const isSameChat = (one: TeamRow, other: TeamRow): boolean => {
  if (one.chat !== undefined && other.chat !== undefined) return one.chat === other.chat;
  return one.who.trim().toLowerCase() === other.who.trim().toLowerCase();
};
const doubleChats = (team: ReadonlyArray<TeamRow>): ReadonlyArray<string> =>
  team
    .filter((row, at) => team.slice(0, at).some((earlier) => isSameChat(earlier, row)))
    .map((row) => `${row.who} has two rows in team: one open text for each chat (give the chat of each row, when they are two chats)`);

const wordsOf = (row: PageRow | TeamRow): number => readerWords(`${row.text ?? ''} ${'advice' in row ? (row.advice ?? '') : ''}`);
const nameOf = (row: PageRow | TeamRow): string => ('id' in row ? `#${row.id}` : row.who);

const sizesOf = (page: FirstPage): ReadonlyArray<string> =>
  SECTIONS.flatMap((name) => {
    const [{ rows, words }, given] = [LIMITS[name], page[name]];
    const many = given.length > rows ? [`${name} has ${given.length} rows, and ${rows} is the most`] : [];
    return [...many, ...given.filter((row) => wordsOf(row) > words).map((row) => `${nameOf(row)} in ${name} has ${wordsOf(row)} words, and ${words} is the most`)];
  });

const isDecision = (item: Item): boolean => item.kind === 'decision';

const placesOf = (page: FirstPage, items: ReadonlyArray<Item>): ReadonlyArray<string> => {
  const known = new Map(items.map((item) => [item.id, item]));
  const ids = idsOf(page);
  const decisions = new Set(items.filter((item) => isDecision(item)).map((item) => item.id));
  const inDecide = page.decide.map((row) => row.id);
  return [
    ...lineFor(
      ids.filter((id) => !known.has(id)),
      'is no item'
    ),
    ...lineFor(
      ids.filter((id, at) => ids.indexOf(id) !== at),
      'is on the page two times: each item has one row'
    ),
    ...lineFor(
      inDecide.filter((id) => known.has(id) && !decisions.has(id)),
      'is in decide, and it is no decision'
    ),
    ...lineFor(
      ids.filter((id) => decisions.has(id) && !inDecide.includes(id)),
      'is a decision: its row goes in decide'
    ),
    ...lineFor(
      page.decide.filter((row) => decisions.has(row.id) && row.advice === undefined).map((row) => row.id),
      'has no advice in decide: say what you recommend and why, or what the owner must know first'
    ),
  ];
};

// What the page has room for (`week-file.ts`): so many near deadlines at least in each part. `isWhole`: also all that is due.
type Part = 'decide' | 'now' | 'team';
export type Room = Readonly<Record<Part, number>> & { readonly isWhole: boolean };
const NO_DEADLINES: Room = { decide: 0, now: 0, team: 0, isWhole: true };

// The part that is the place of an item. The agent can put an action in Team, and it still counts for Now.
const PARTS: Readonly<Record<Item['kind'], Part>> = { decision: 'decide', action: 'now', task: 'now', waiting: 'team' };
export const partOf = (item: Item): Part => PARTS[item.kind];

// The program names all the missing ones, and the agent chooses which of them get the rows, when not all can. Each part has its own
// number, so that the agent never takes an item out of Now for one that has room only in Team.
const lostDeadlines = (page: FirstPage, items: ReadonlyArray<Item>, today: string, room: Room): ReadonlyArray<string> => {
  const shown = new Set(idsOf(page));
  const near = items.filter((item) => isNear(item, today));
  return (['decide', 'now', 'team'] as const).flatMap((part) => {
    const group = near.filter((item) => partOf(item) === part);
    const missing = group.filter((item) => !shown.has(item.id)).map((item) => item.id);
    const count = room[part] - (group.length - missing.length);
    const problem = `has a deadline by ${nearDay(today)} and no row: put ${count} of these in ${part}, and take out less urgent rows if it is full`;
    return count > 0 ? lineFor(missing, problem) : [];
  });
};

const isOpenBy = (item: Item, today: string): boolean => item.state === 'open' && item.due !== null && item.due <= today;

// While the page has room for it, a decision that is due, or a thing to do today, must not be in the annex alone. An old late
// item can: the page counts it.
const forgottenOf = (page: FirstPage, items: ReadonlyArray<Item>, today: string): ReadonlyArray<string> => {
  const shown = new Set(idsOf(page));
  const due = items.filter((item) => isOpenBy(item, today) && !shown.has(item.id));
  const decisions = page.decide.length < LIMITS.decide.rows ? due.filter((item) => isDecision(item)) : [];
  const room = LIMITS.now.rows - page.now.length;
  const toDo = room > 0 ? due.filter((item) => (item.kind === 'action' || item.kind === 'task') && item.due === today) : [];
  return [
    ...lineFor(
      decisions.map((item) => item.id),
      'is a decision that is due today or late, and it is not in decide'
    ),
    ...lineFor(
      toDo.map((item) => item.id),
      `is due today and has no row: now has room for ${room} more`
    ),
  ];
};

// An item that closed since the agent chose the rows takes its row with it: a refresh starts from the choice of the last run.
const withOpen = (page: FirstPage, items: ReadonlyArray<Item>): FirstPage => {
  const closed = new Set(items.filter((item) => item.state !== 'open').map((item) => item.id));
  const openRows = (rows: ReadonlyArray<PageRow>): ReadonlyArray<PageRow> => rows.filter((row) => !closed.has(row.id));
  const team = page.team.map((row) => ({ ...row, ids: row.ids.filter((id) => !closed.has(id)) })).filter((row) => row.ids.length > 0);
  return { now: openRows(page.now), decide: openRows(page.decide), notes: openRows(page.notes), team };
};

export const refusedPage = (problems: ReadonlyArray<string>): Result<never, Problem> => err({ message: `firstPage: ${problems.join('. ')}` });

// All the problems at once, so that one correction is enough.
export const checkFirstPage = (given: FirstPage, items: ReadonlyArray<Item>, today: string, room: Room = NO_DEADLINES): Result<FirstPage, Problem> => {
  const page = withOpen(given, items);
  const problems = [
    ...placesOf(page, items),
    ...lostDeadlines(page, items, today, room),
    ...(room.isWhole ? forgottenOf(page, items, today) : []),
    ...doubleChats(page.team),
    ...sizesOf(page),
  ];
  return problems.length === 0 ? ok(page) : refusedPage(problems);
};
