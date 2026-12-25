import { dayBefore } from './calendar-day.ts';
import type { Change } from './changes.ts';
import type { Awaited, FirstCopy } from './first-copy.ts';
import { isTime } from './run-state.ts';
import type { CopyTime, StoreSync } from './store-sync.ts';
import { copyTimeOf, extensionFor } from './store-sync.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// A source of the first copy that comes later than the other ones is treated as in the first plan: its last days are
// news, and what is older is only counted. An item is counted only when three things prove that it is older: its folder
// was not in the store before, the sync tool says that the item is new in the store, and the item did not change since. In any doubt it is
// shown, with a mark.

// A top folder of the store that a missing source can come into. `depth`: how many folders below it hold one source, or one
// library or channel (`Teams/Sales/Deals`).
type Place = { readonly folder: string; readonly depth: number };
const PLACES: ReadonlyMap<string, ReadonlyArray<Place>> = new Map([
  ['mailbox', [{ folder: 'Mailbox', depth: 0 }]],
  ['calendar', [{ folder: 'Calendar', depth: 0 }]],
  ['chats', [{ folder: 'Chats', depth: 1 }]],
  ['todo', [{ folder: 'To Do', depth: 1 }]],
  ['group', [{ folder: 'Group inboxes', depth: 1 }]],
  ['notebook', [{ folder: 'OneNote', depth: 1 }]],
  ['lists', [{ folder: 'SharePoint lists', depth: 1 }]],
  ['plan', [{ folder: 'Planner', depth: 1 }]],
  ['team', [{ folder: 'Teams', depth: 2 }]],
  // The list of the sync tool gives one kind to the three.
  [
    'site',
    [
      { folder: 'SharePoint sites', depth: 2 },
      { folder: 'OneDrive', depth: 1 },
      { folder: 'Loop workspaces', depth: 1 },
    ],
  ],
]);
export const DEPTHS: ReadonlyMap<string, number> = new Map(Iterator.from(PLACES.values()).flatMap((places) => places.map(({ folder, depth }) => [folder, depth] as const)));

// `.marcel/late-sources.json`: one entry for each top folder that a source is missing in. The name in the list is not the
// name of the folder, so the folders themselves say what came. `since`: the first day on which the owner asked for one of
// them, or null when the program does not know it. `folders`: the folders of the sources, each with the time of the look that
// saw it first, or null when it was there from the start.
export type LatePlace = { readonly folder: string; readonly since: string | null; readonly folders: Readonly<Record<string, string | null>> };

const FIRST_DAYS = 2;
const MAILBOX = 'Mailbox';

const placesOf = (awaited: ReadonlyArray<Awaited>): ReadonlySet<string> => new Set(awaited.flatMap(({ kind }) => (PLACES.get(kind) ?? []).map(({ folder }) => folder)));

export const awaitedPlaces = ({ missing, refused }: FirstCopy): ReadonlySet<string> => placesOf([...missing, ...refused]);

const isOpen = (arrivedAt: string | null, cursor: string | undefined): boolean => arrivedAt !== null && (cursor === undefined || Date.parse(arrivedAt) > Date.parse(cursor));

// What one look at the store saw. `present`: the folders of the sources in each top folder. One that cannot be listed is not in it.
export type Look = { readonly at: string; readonly cursor: string | undefined; readonly present: ReadonlyMap<string, ReadonlyArray<string>> };

// The first of the times, or null when one of them is not known: it can be the first one.
const firstOf = (times: ReadonlyArray<string | null>): string | null => {
  const known = times.filter((time) => time !== null).toSorted((left, right) => Date.parse(left) - Date.parse(right));
  return known.length === times.length ? (known[0] ?? null) : null;
};

// The places after a look. A source that Microsoft refuses for good stays in the count: it can come one day too, and it
// changes nothing for the folders that are there.
export const placesAfter = (before: ReadonlyArray<LatePlace>, copy: FirstCopy, { at, cursor, present }: Look): ReadonlyArray<LatePlace> => {
  const [awaited, missing] = [awaitedPlaces(copy), placesOf(copy.missing)];
  const names = [...new Set([...before.map(({ folder }) => folder), ...awaited])];
  return names.flatMap((folder) => {
    const [place, seen] = [before.find((one) => one.folder === folder), present.get(folder)];
    if (seen === undefined) return place ?? [];
    // The mail and the calendar are one source each. While it is missing, more of it comes with each update.
    const isComing = DEPTHS.get(folder) === 0 && missing.has(folder);
    const timeOf = (name: string): string | null => {
      if (isComing) return at;
      if (place === undefined) return null;
      return place.folders[name] ?? (Object.hasOwn(place.folders, name) ? null : at);
    };
    const folders = Object.fromEntries(seen.map((name) => [name, timeOf(name)]));
    // A damaged list does not say that nothing is missing.
    const isDone = copy.unsure !== 'damaged' && !awaited.has(folder) && Object.values(folders).every((arrivedAt) => !isOpen(arrivedAt, cursor));
    const asked = [...copy.missing, ...copy.refused].flatMap((one) => (placesOf([one]).has(folder) ? (one.since ?? null) : []));
    const since = firstOf([...asked, ...(place === undefined ? [] : [place.since])]);
    return isDone ? [] : { folder, since, folders };
  });
};

// A folder that came after the last closed run. `since` is of its place. `copies`: when set-ups wrote in it. What is new in the
// store from such a time is as old as it says.
export type LateFolder = { readonly folder: string; readonly since: string | null; readonly arrivedAt: string; readonly copies?: ReadonlyArray<CopyTime> };

export const lateFolders = (places: ReadonlyArray<LatePlace>, cursor: string): ReadonlyArray<LateFolder> =>
  places.flatMap(({ since, folders }) =>
    Object.entries(folders).flatMap(([folder, arrivedAt]) => (arrivedAt !== null && isOpen(arrivedAt, cursor) ? { folder, since, arrivedAt } : []))
  );

// The sources that came in a set-up that failed, for the runs in which the next set-up is still new (`extensionFor`). A closed run can
// have shown them, and a part of them can still come: only an old item that one of the set-ups wrote is no news.
export const cameFolders = (sync: StoreSync | undefined, cursor: string): ReadonlyArray<LateFolder> => {
  if (sync === undefined) return [];
  const { came = [], copies = [] } = extensionFor(sync, cursor) ?? {};
  return came.map(({ source, since }) => ({ folder: source, since, arrivedAt: since, copies: [...copies, copyTimeOf(sync)] }));
};

// The late folder that a change is in.
export const lateOf = (late: ReadonlyArray<LateFolder>, change: Change): LateFolder | undefined => {
  if (change.source === 'mail') return change.kind === 'new' ? late.find(({ folder }) => folder === MAILBOX) : undefined;
  return change.source === 'file' ? late.find(({ folder }) => change.path.startsWith(`${folder}/`)) : undefined;
};

// What a change file of the sync tool says about a note (its `docs/change-file.md`).
// `key`: the id of its item, for a row that has one.
export type NoteRow = { readonly run: string; readonly kind: string; readonly when: string | null; readonly key?: string };

export const noteRowsIn = (changeFile: string): ReadonlyArray<readonly [string, NoteRow]> =>
  changeFile.split('\n').flatMap((line) => {
    const { path, run, kind, when, key } = jsonFieldsOf(line);
    if (typeof path !== 'string' || typeof kind !== 'string' || !isTime(run)) return [];
    return [[path, { run, kind, when: isTime(when) ? when : null, ...(typeof key === 'string' && { key }) }] as const];
  });

// The rows of a note. A file that came with an item (`2026-12-01/_linked/Plan.docx.md`, `Review.attachments/Plan.docx.md`) has no
// row of its own: the item in the same place has one.
export const rowsOfNote = (rows: ReadonlyMap<string, ReadonlyArray<NoteRow>>, path: string): ReadonlyArray<NoteRow> => {
  const own = rows.get(path);
  if (own !== undefined) return own;
  const owner = /^(.+?)(?:\/_(?:linked|attachments)|\.attachments)\//.exec(path)?.[1];
  if (owner === undefined) return [];
  const ofItem = rows.get(`${owner}.md`);
  if (ofItem !== undefined) return ofItem;
  return [...rows].flatMap(([other, found]) => (other.slice(0, Math.max(other.lastIndexOf('/'), 0)) === owner ? found : []));
};

const TIMES = /^(?:last_modified|last_message|created|completed): "?([^"]+)"?$/;

// The last time that the front matter of a note gives. Undefined: it gives none.
export const itemTimeOf = (note: string): string | undefined => {
  const [first, ...lines] = note.split(/\r?\n/);
  const times = lines.slice(0, first === '---' ? Math.max(lines.indexOf('---'), 0) : 0).flatMap((line) => {
    const time = Date.parse(TIMES.exec(line)?.[1] ?? '');
    return Number.isNaN(time) ? [] : time;
  });
  return times.length === 0 ? undefined : new Date(Math.max(...times)).toISOString();
};

// `news`: it changed after the border, or it came to a folder that was there. `older`: it is as it was before the border.
// `unsure`: nothing tells when it changed (a Planner card has no such time), or on which day the owner asked for it.
export type Judgement = 'news' | 'older' | 'unsure';

// What changed from this day on is news. With no day of the question, it is surely not after the day on which the folder came.
const borderOf = ({ since, arrivedAt }: LateFolder): string => dayBefore(new Date(since ?? arrivedAt), FIRST_DAYS);

export const judgeMail = (late: LateFolder, at: string): Judgement => {
  if (at >= borderOf(late)) return 'news';
  return late.since === null ? 'unsure' : 'older';
};

const isCopied = ({ arrivedAt, copies = [] }: LateFolder, run: string): boolean => {
  const at = Date.parse(run);
  return at <= Date.parse(arrivedAt) || copies.some(({ from, to }) => Date.parse(from) <= at && at <= Date.parse(to));
};

// `rows`: what the change files after the last closed run say about the note. `note`: its text.
export const judgeNote = (late: LateFolder, rows: ReadonlyArray<NoteRow>, note: string): Judgement => {
  if (rows.some(({ kind }) => kind !== 'added')) return 'news';
  const border = borderOf(late);
  const times = rows.map(({ when }) => when);
  if ((itemTimeOf(note) ?? '') >= border || times.some((time) => time !== null && time >= border)) return 'news';
  // What came after its folder can be new there, also with an old time: a file that moved keeps its time.
  const isProved = late.since !== null && rows.length > 0 && rows.every(({ run, when }) => when !== null && isCopied(late, run));
  return isProved ? 'older' : 'unsure';
};

const isEntry = (value: [string, unknown]): value is [string, string | null] => value[1] === null || isTime(value[1]);

export const parseLatePlaces = (text: string): ReadonlyArray<LatePlace> => {
  const { places } = jsonFieldsOf(text);
  if (!Array.isArray(places)) return [];
  return places.flatMap((value: unknown) => {
    const { folder, since, folders } = new Object(value) as Readonly<Record<string, unknown>>;
    if (typeof folder !== 'string' || (since !== null && !isTime(since))) return [];
    return { folder, since, folders: Object.fromEntries(Object.entries(new Object(folders)).filter((entry) => isEntry(entry))) };
  });
};
export const latePlacesText = (places: ReadonlyArray<LatePlace>): string => `${JSON.stringify({ places }, undefined, 2)}\n`;
