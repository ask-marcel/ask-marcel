import { dayBefore, isDay } from './calendar-day.ts';
import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `.marcel/store-sync.json`: the last ask-marcel-office-sync sync that store-setup started. One sync at a time: while it
// runs, collect starts no ask-marcel-office-sync and a second store-setup is refused.

// How far back the store reaches: a first day (`since`, a day or `all`), or a count of days before each run.
export type SyncWindow = { readonly since: string } | { readonly sinceDays: number };

export const windowFlags = (window: SyncWindow): ReadonlyArray<string> => ('since' in window ? ['--since', window.since] : ['--since-days', String(window.sinceDays)]);

// What the store held when the sync started, for a sync that extends a store that has sources. `firstDay` is the
// first day of the earlier window, or null when it is not known or is `all`. `sources` are the source folders.
// `came`: the sources that came later, in set-ups that failed, each with the start of its set-up. `copies`: when these set-ups wrote.
// Such a source can be there in part, so its items are judged one by one (`cameFolders` in `late-source.ts`).
export type CameSource = { readonly source: string; readonly since: string };
export type CopyTime = { readonly from: string; readonly to: string };
export type Earlier = {
  readonly firstDay: string | null;
  readonly sources: ReadonlyArray<string>;
  readonly came?: ReadonlyArray<CameSource>;
  readonly copies?: ReadonlyArray<CopyTime>;
};

// `hasCopied`: a set-up that did not end well, and only because of sources that it asked for by their name. The store has its window and
// all the rest, and the open names come later (`late-source.ts`).
export type SyncEnd = { readonly endedAt: string; readonly ok: boolean; readonly exitCode: number | null; readonly lastLine: string; readonly hasCopied?: true };

export type StoreSync = {
  readonly pid: number;
  readonly startedAt: string;
  readonly window: SyncWindow;
  readonly sources: ReadonlyArray<string>;
  readonly background: boolean;
  readonly earlier: Earlier | null;
  readonly end: SyncEnd | null;
};

export type SyncStatus = 'running' | 'done' | 'failed';

// store-setup stops ask-marcel-office-sync after 4 hours. A sync with no end after that time and a margin is not running,
// also when its process id now names another program.
export const SYNC_LIMIT_MS = 14_400_000;
const SYNC_MARGIN_MS = 600_000;

export const NO_RESULT = 'the sync stopped with no result: its process is gone (a crash or a restart of the computer)';
export const OVER_LIMIT = 'the sync passed its limit of 4 hours with no result';

export const statusOf = (sync: StoreSync, alive: boolean, now: Date): SyncStatus => {
  if (sync.end !== null) return sync.end.ok ? 'done' : 'failed';
  return alive && now.getTime() - Date.parse(sync.startedAt) < SYNC_LIMIT_MS + SYNC_MARGIN_MS ? 'running' : 'failed';
};

// The last line of the sync, or why a sync with no end is not running.
export const lastLineOf = (sync: StoreSync, status: SyncStatus, alive: boolean): string => {
  if (sync.end !== null) return sync.end.lastLine;
  if (status === 'running') return '';
  return alive ? OVER_LIMIT : NO_RESULT;
};

// The first day of a window on the day of `now`, or null for `all`.
export const firstDayOf = (window: SyncWindow, now: Date): string | null => {
  if ('sinceDays' in window) return dayBefore(now, window.sinceDays);
  return isDay(window.since) ? window.since : null;
};

// Has the store all that the set-up asked for, or all but some names?
const isInStore = ({ end }: StoreSync): boolean => end !== null && (end.ok || end.hasCopied === true);

// The first day that the copy holds, or 'all'. A set-up that did not bring its days and that extends a store can have its older days only in
// part, so the day of before counts. Undefined: not known.
export const copyFromOf = (sync: StoreSync | undefined): string | undefined => {
  if (sync === undefined) return undefined;
  const { window, startedAt, earlier } = sync;
  if (earlier !== null && !isInStore(sync)) return earlier.firstDay ?? undefined;
  const own = firstDayOf(window, new Date(startedAt));
  if (own === null) return 'all';
  return [own, earlier?.firstDay ?? own].toSorted((left, right) => left.localeCompare(right))[0];
};

// When a sync wrote. One with no end wrote until its limit at most.
export const copyTimeOf = ({ startedAt, end }: StoreSync): CopyTime => ({
  from: startedAt,
  to: end?.endedAt ?? new Date(Date.parse(startedAt) + SYNC_LIMIT_MS).toISOString(),
});

// The earlier window of a sync that failed, with the sources that came since its start.
const withCame = (sync: StoreSync, earlier: Earlier, roots: ReadonlyArray<string>): Earlier => {
  const before = earlier.came ?? [];
  const known = new Set([...earlier.sources, ...before.map(({ source }) => source)]);
  const came = [...before, ...roots.flatMap((source) => (known.has(source) ? [] : { source, since: sync.startedAt }))];
  return came.length === 0 ? earlier : { ...earlier, came, copies: [...(earlier.copies ?? []), copyTimeOf(sync)] };
};

// The earlier window of a new sync. A previous sync that ended well, or that only misses some names, gives its window.
// Another one can have changed the store in part: its own earlier window stays, and what came since is noted. With no
// previous sync, the day of the oldest message of the store stands for the first day: an older message can only come from
// the new sync.
export const earlierOf = (
  previous: { readonly sync: StoreSync; readonly status: SyncStatus } | undefined,
  roots: ReadonlyArray<string>,
  oldestDay: string | null,
  now: Date
): Earlier | null => {
  if (roots.length === 0) return null;
  if (previous !== undefined && isInStore(previous.sync)) return { firstDay: firstDayOf(previous.sync.window, now), sources: roots };
  if (previous?.sync.earlier) return withCame(previous.sync, previous.sync.earlier, roots);
  return { firstDay: oldestDay, sources: roots };
};

// The folders of ask-marcel-office-sync that hold one source in each subfolder (the `CATEGORY_FOLDER` of ask-marcel-office-sync).
export const CATEGORY_FOLDERS: ReadonlySet<string> = new Set([
  'SharePoint sites',
  'Loop workspaces',
  'OneDrive',
  'Group inboxes',
  'To Do',
  'Teams',
  'OneNote',
  'SharePoint lists',
  'Planner',
]);

// The source of a note: its top folder, or the top folder and the next one in a category folder.
export const sourceOf = (path: string): string => {
  const parts = path.split('/', 2);
  const top = parts[0] ?? '';
  return parts.length === 2 && CATEGORY_FOLDERS.has(top) ? parts.join('/') : top;
};

// The day of a note whose path holds it: `Chats/<chat>/<day>.md` and `Calendar/<day>/<event>.md`.
const dayOfNote = (path: string): string | undefined => {
  const parts = path.split('/');
  if (parts[0] === 'Chats') return path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, '');
  return parts[0] === 'Calendar' ? parts[1] : undefined;
};

// The extension of a sync is used by the first run whose cursor is before its end (or its start, with no end).
// After that run, the cursor is past it: the baseline counts one time only.
export const extensionFor = (sync: StoreSync | undefined, cursor: string): Earlier | undefined => {
  if (sync?.earlier == null) return undefined;
  return Date.parse(sync.end?.endedAt ?? sync.startedAt) > Date.parse(cursor) ? sync.earlier : undefined;
};

// No first day (`all`, or not known) has no day before it.
const isBefore = (day: string | undefined, firstDay: string | null): boolean => firstDay !== null && day !== undefined && isDay(day) && day < firstDay;

// A note that the extension added: a source that the store did not hold, or a day before the earlier window.
export const isExtensionNote = (earlier: Earlier, path: string): boolean => !earlier.sources.includes(sourceOf(path)) || isBefore(dayOfNote(path), earlier.firstDay);

// A new message that the extension added: received before the first day of the earlier window (days in UTC).
export const isExtensionMessage = (earlier: Earlier, utc: string): boolean => utc < (earlier.firstDay ?? '');

const isWindow = (fields: Readonly<Record<string, unknown>>): SyncWindow | undefined => {
  if (typeof fields.since === 'string') return { since: fields.since };
  return Number.isSafeInteger(fields.sinceDays) && Number(fields.sinceDays) >= 0 ? { sinceDays: Number(fields.sinceDays) } : undefined;
};

const isTexts = (value: unknown): value is ReadonlyArray<string> => Array.isArray(value) && value.every((item) => typeof item === 'string');

// No list, or one whose entries all have these texts and these times.
const isListOf = (value: unknown, texts: ReadonlyArray<string>, times: ReadonlyArray<string>): boolean => {
  if (value === undefined) return true;
  if (!Array.isArray(value)) return false;
  return value.every((entry: unknown) => {
    const fields = jsonFieldsOf(JSON.stringify(entry));
    return texts.every((name) => typeof fields[name] === 'string') && times.every((name) => isTime(fields[name]));
  });
};

type CameFields = Pick<Earlier, 'came' | 'copies'>;
const isCame = (fields: Readonly<Record<string, unknown>>): fields is CameFields => isListOf(fields.came, ['source'], ['since']) && isListOf(fields.copies, [], ['from', 'to']);

const firstDayIn = ({ firstDay }: Readonly<Record<string, unknown>>): string | null | undefined =>
  firstDay === null || (typeof firstDay === 'string' && isDay(firstDay)) ? firstDay : undefined;

const earlierFrom = (value: unknown): Earlier | null | undefined => {
  if (value === null) return null;
  const fields = jsonFieldsOf(JSON.stringify(value ?? 0));
  const [firstDay, sources] = [firstDayIn(fields), fields.sources];
  if (firstDay === undefined || !isTexts(sources) || !isCame(fields)) return undefined;
  const { came, copies } = fields;
  return { firstDay, sources, ...(came !== undefined && { came }), ...(copies !== undefined && { copies }) };
};

const endFrom = (value: unknown): SyncEnd | null | undefined => {
  if (value === null) return null;
  const fields = jsonFieldsOf(JSON.stringify(value ?? 0));
  const exitCode = Number.isSafeInteger(fields.exitCode) || fields.exitCode === null ? (fields.exitCode as number | null) : undefined;
  if (exitCode === undefined || typeof fields.ok !== 'boolean' || typeof fields.lastLine !== 'string' || !isTime(fields.endedAt)) return undefined;
  return { endedAt: fields.endedAt, ok: fields.ok, exitCode, lastLine: fields.lastLine, ...(fields.hasCopied === true && { hasCopied: true }) };
};

const NOT_A_RECORD = { message: 'not a store sync record' };

const pidOf = (value: unknown): number | undefined => (Number.isSafeInteger(value) && Number(value) > 0 ? Number(value) : undefined);

type Shaped = { readonly background: boolean; readonly sources: ReadonlyArray<string>; readonly startedAt: string };

const isShaped = (fields: Readonly<Record<string, unknown>>): fields is Shaped => typeof fields.background === 'boolean' && isTexts(fields.sources) && isTime(fields.startedAt);

export const parseStoreSync = (text: string): Result<StoreSync, { readonly message: string }> => {
  const fields = jsonFieldsOf(text);
  const [pid, window] = [pidOf(fields.pid), isWindow(jsonFieldsOf(JSON.stringify(fields.window ?? 0)))];
  const [earlier, end] = [earlierFrom(fields.earlier), endFrom(fields.end)];
  if (pid === undefined || window === undefined || earlier === undefined || end === undefined || !isShaped(fields)) return err(NOT_A_RECORD);
  return ok({ pid, startedAt: fields.startedAt, window, sources: fields.sources, background: fields.background, earlier, end });
};

export const serializeStoreSync = (sync: StoreSync): string => `${JSON.stringify(sync, undefined, 2)}\n`;
