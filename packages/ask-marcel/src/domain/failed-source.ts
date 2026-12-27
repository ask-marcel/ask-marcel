import type { FailedRow } from './failed-part.ts';
import { cut, isKept, isPartOf, keyOf, nameOf, partRow, refusedPart, shownNameOf, wholeRows } from './failed-part.ts';
import { plainReason, reasonFor } from './plain-reason.ts';
import type { WholePlace } from './problem-file.ts';
import { idIn } from './problem-file.ts';
import { isTime } from './run-state.ts';
import type { SyncedSource } from './synced-source.ts';
import { oneLine } from './synced-source.ts';
import type { Told } from './told.ts';
import { asClosed, asShown, isDue, toldIn } from './told.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { localOf } from './zone-time.ts';

// A source of the store that failed as a whole, or a part of it (`failed-part.ts`). The update of ask-marcel-office-sync passes over it and ends well, so the
// other sources go on, and only the problem file of that update names it. It stands still until it works again.
export type FailedSource = FailedRow & {
  // The start of the first update that failed on it. Not `exact`: it failed already when the program looked first.
  readonly since: string;
  readonly exact: boolean;
  // Up to this time the runs before the failure read the source.
  readonly readTo: string;
  // The store kept it when it failed. When it is gone from the store later, the owner stopped its copy.
  readonly isKept?: true;
};

// The chats work again after a failure. Their day notes come as news, but a run reads only the messages of a note after its
// last run. So one run must read them from `readTo`. The items of each other source come as news one by one.
// `again`: a scheduled run read them, and the owner did not continue it. Their notes are not news a second time.
// `waiting`: the chats do not fail as a whole any more, but none works, so there is nothing to read yet.
type ChatGap = Told & { readonly readTo: string; readonly again?: true; readonly waiting?: true };

// `.marcel/failed-sources.json`. `at`: the start of the last full update that was read. `told`: what the last plan says.
export type FailedState = {
  readonly at: string;
  readonly sources: ReadonlyArray<FailedSource>;
  readonly told: { readonly at: string; readonly keys: ReadonlyArray<string> } | null;
  readonly chatGap: ChatGap | null;
  // Each source of the store that an update asks for failed.
  readonly isAll?: true;
  // A version of ask-marcel wrote this whose ask-marcel-office-sync asks again for what 0.3.0 gave up.
  readonly asksAgain?: true;
};

export type Failed = Pick<FailedState, 'sources' | 'isAll'>;

// The run that asks. `startedAt`: the start of its collect. `cursor`: the end of the last run that closed. `pending`: the
// record of a scheduled run that the owner did not continue.
export type AskingRun = { readonly startedAt: string; readonly cursor: string; readonly pending: string };

const VERSION = 1;
// The row of a whole source has the name of the source as its item, and says at which step it failed.
const AT_STEP = /^failed at [^:]+: /;
const CHATS = 'chats';
// No update asks for the people directory, so it has no row when each other source fails.
const PEOPLE = 'people';
// More lines than this say nothing to a person. The digest gives more of them.
const [PLAN_LINES, DIGEST_LINES] = [5, 30];
const DIGEST_NAME = 120;
const TELL_AGAIN_MS = 7 * 86_400_000;

// The rows of whole sources and of whole parts in `_runs/<stamp>/problems.jsonl` (ask-marcel-office-sync `docs/problems-file.md`).
const rowsIn = (text: string, wanted: 'failed' | 'given-up'): ReadonlyArray<FailedRow> =>
  text.split('\n').flatMap((line) => {
    const { version, source_kind: kind, source, list, item, message } = jsonFieldsOf(line);
    const isRow = version === VERSION && list === wanted && typeof kind === 'string' && typeof source === 'string' && typeof item === 'string' && typeof message === 'string';
    if (!isRow) return [];
    if (item === source && AT_STEP.test(message)) return { kind, source: oneLine(source), reason: oneLine(message.replace(AT_STEP, '')) };
    return partRow({ kind, source, part: item, reason: message }).map((row) => ({ ...row, ...idIn(jsonFieldsOf(line)) }));
  });

export const failedRowsIn = (text: string): ReadonlyArray<FailedRow> => rowsIn(text, 'failed');

export const givenUpKeysIn = (text: string): ReadonlyArray<string> => rowsIn(text, 'given-up').map((row) => keyOf(row));

// The state without what the last plan told of a part that the update gave up. Such a part has no row in the next updates,
// but it does not "work again", and neither does its source.
export const withoutGivenUp = (state: FailedState | undefined, text: string): FailedState | undefined => {
  if (state?.told === undefined || state.told === null) return state;
  const givenUp = givenUpKeysIn(text);
  const isLeft = (key: string): boolean => givenUp.every((one) => !(one === key || isPartOf(one, key)));
  return { ...state, told: { ...state.told, keys: state.told.keys.filter((key) => isLeft(key)) } };
};

// The parts that no update can say of that they work again: a chat or channel that refuses the owner now, and a chat that
// was not read since it failed, because the owner left it.
const silentParts = (places: ReadonlyArray<WholePlace>, kept: ReadonlyArray<SyncedSource>, rows: ReadonlyArray<FailedRow>): ReadonlySet<string> => {
  const failing = new Set(rows.map((row) => keyOf(row)));
  const unread = kept.flatMap(({ kind, name, unread: parts = [] }) => parts.map((part) => keyOf({ kind, source: name, part })));
  return new Set([...places.map((place) => keyOf(refusedPart(place))), ...unread.filter((key) => !failing.has(key))]);
};

// Does no chat of the store work? Each one refuses the owner, fails, or was not read.
export const isNoChatRead = (places: ReadonlyArray<WholePlace>, kept: ReadonlyArray<SyncedSource>, rows: ReadonlyArray<FailedRow>): boolean => {
  const mute = new Set([...silentParts(places, kept, rows), ...rows.map((row) => keyOf(row))].filter((key) => key.startsWith(`${CHATS}: `)));
  const chats = kept.filter(({ kind }) => kind === CHATS);
  return mute.size > 0 && chats.length > 0 && chats.every(({ kind, name, parts }) => parts.every((part) => mute.has(keyOf({ kind, source: name, part }))));
};

// The same for such a part, and for a source when each part of it is one. The list with no access tells the owner of the
// ones that refuse.
export const withoutSilent = (
  state: FailedState | undefined,
  places: ReadonlyArray<WholePlace>,
  kept: ReadonlyArray<SyncedSource>,
  rows: ReadonlyArray<FailedRow>
): FailedState | undefined => {
  if (state === undefined || state.told === null) return state;
  const parts = silentParts(places, kept, rows);
  const isNoChat = isNoChatRead(places, kept, rows);
  const isWhole = ({ kind, name, parts: own }: SyncedSource): boolean => own.length > 0 && own.every((part) => parts.has(keyOf({ kind, source: name, part })));
  const whole = kept.filter((one) => isWhole(one) || (one.kind === CHATS && isNoChat));
  const silent = new Set([...parts, ...whole.map(({ kind, name }) => keyOf({ kind, source: name }))]);
  return { ...state, told: { ...state.told, keys: state.told.keys.filter((key) => !silent.has(key)) } };
};

const isChats = (one: FailedRow): boolean => one.kind === CHATS && one.part === undefined;

const earliest = (times: ReadonlyArray<string>): string => times.toSorted((one, other) => Date.parse(one) - Date.parse(other))[0] ?? '';

// The chats that failed before and work now leave a gap. A gap that no run read stays, and it waits while no chat works.
const gapAfter = (before: FailedState | undefined, rows: ReadonlyArray<FailedRow>, isNoChat: boolean): ChatGap | null => {
  if (rows.some((row) => isChats(row))) return null;
  const failed = before?.sources.find((one) => isChats(one));
  const open = failed === undefined ? (before?.chatGap ?? null) : { readTo: failed.readTo, shownIn: null, closed: false };
  if (open === null) return null;
  const { readTo, shownIn, closed, again }: ChatGap = open;
  return { readTo, shownIn, closed, ...(again === true && { again }), ...(isNoChat && { waiting: true }) };
};

// The state without the sources that the owner stopped: they are not in the store any more. They do not "work again".
const withoutStopped = (state: FailedState, rows: ReadonlyArray<FailedRow>, kept: ReadonlyArray<SyncedSource>): FailedState => {
  if (kept.length === 0) return state;
  const failing = new Set(rows.map((row) => keyOf(row)));
  const stopped = new Set(state.sources.filter((one) => one.isKept === true && !isKept(one, kept) && !failing.has(keyOf(one))).map((one) => keyOf(one)));
  const told = state.told === null ? null : { ...state.told, keys: state.told.keys.filter((key) => !stopped.has(key)) };
  return { ...state, told, sources: state.sources.filter((one) => !stopped.has(keyOf(one))) };
};

// What the program knows of this source from before. A part that had one line with the other parts takes the times of that
// line, and such a line (`isMerged`) the ones of the part that failed first.
const firstFailure = (known: ReadonlyArray<FailedSource>, row: FailedRow, isMerged: boolean): FailedSource | undefined => {
  const key = keyOf(row);
  const own = known.find((one) => keyOf(one) === key);
  const near = known.filter((one) => isPartOf(key, keyOf(one)) || (isMerged && isPartOf(keyOf(one), key)));
  return own ?? near.toSorted((one, other) => Date.parse(one.since) - Date.parse(other.since))[0];
};

// After the update that started at `at`. A source that failed before keeps its first times. The update before this one
// (`before.at`) can be earlier than the cursor, and later when its run did not close: the earlier one counts. `kept`: the
// sources of the store, or nothing when the program cannot tell.
// `isNoChat`: no chat of the store works.
type Update = { readonly at: string; readonly cursor: string; readonly found: ReadonlyArray<FailedRow>; readonly kept: ReadonlyArray<SyncedSource>; readonly isNoChat: boolean };
export const nextState = (last: FailedState | undefined, { at, cursor, found, kept, isNoChat }: Update): FailedState => {
  const rows = wholeRows(found, kept);
  const before = last === undefined ? undefined : withoutStopped(last, rows, kept);
  const known = before?.sources ?? [];
  const failing = new Set(found.map((row) => keyOf(row)));
  const readTo = earliest([cursor, ...(before === undefined ? [] : [before.at])]);
  const sources = rows.map((row) => {
    const first = { since: at, exact: before !== undefined, readTo: isChats(row) ? (before?.chatGap?.readTo ?? readTo) : readTo };
    const { since, exact, readTo: readBefore } = firstFailure(known, row, !failing.has(keyOf(row))) ?? first;
    return { ...row, since, exact, readTo: readBefore, ...(isKept(row, kept) && { isKept: true as const }) };
  });
  const asked = kept.filter(({ kind }) => kind !== PEOPLE);
  const isAll = asked.length > 0 && asked.every(({ kind, name }) => rows.some((row) => keyOf(row) === keyOf({ kind, source: name })));
  return { at, sources, told: before?.told ?? null, chatGap: gapAfter(before, rows, isNoChat), ...(isAll && { isAll: true }), asksAgain: true };
};

// Does this update name a source for the first time?
export const isNewlyFailed = ({ at, sources }: FailedState): boolean => sources.some((one) => one.since === at);

// ask-marcel-office-sync 0.3.0 gave up a chat after three failed updates, and the next version asks for it again. So a source
// whose part an earlier update gave up (`givenUp`) can have failed before the first update that names it now.
export const withEarlierFailures = (state: FailedState, givenUp: ReadonlyArray<string>): FailedState => {
  const isEarlier = (one: FailedSource): boolean => one.since === state.at && givenUp.some((key) => key === keyOf(one) || isPartOf(key, keyOf(one)));
  return { ...state, sources: state.sources.map((one) => (isEarlier(one) ? { ...one, exact: false } : one)) };
};

// The state without a gap that a run read and closed.
export const withoutReadGap = (state: FailedState, { startedAt, pending }: AskingRun): FailedState =>
  state.chatGap === null || isDue(state.chatGap, startedAt, pending) ? state : { ...state, chatGap: null };

export const shownGap = (state: FailedState, { startedAt, pending }: AskingRun): FailedState => {
  const { chatGap } = state;
  if (chatGap === null || chatGap.waiting === true) return state;
  const isReadBefore = chatGap.closed && chatGap.shownIn !== startedAt;
  return { ...state, chatGap: { ...asShown(chatGap, startedAt, pending), ...(isReadBefore && { again: true }) } };
};

export const closedGap = (state: FailedState, startedAt: string): FailedState => (state.chatGap === null ? state : { ...state, chatGap: asClosed(state.chatGap, startedAt) });

export const toldState = (state: FailedState, at: string): FailedState => ({ ...state, told: { at, keys: state.sources.map((one) => keyOf(one)) } });

// The sources that the last plan names and that do not fail any more. A source does not work again while a part of it fails,
// and a part does not while its whole source fails.
const worksAgain = (state: FailedState): ReadonlyArray<string> => {
  const failing = state.sources.map((one) => keyOf(one));
  const isFailing = (key: string): boolean => failing.some((one) => one === key || isPartOf(one, key) || isPartOf(key, one));
  return (state.told?.keys ?? []).filter((key) => !isFailing(key)).map((key) => key.slice(key.indexOf(': ') + 2));
};

// Must a run make the plan again, also with nothing new? When the last plan does not name the sources that fail now, one
// time a week while one fails, and when the run must read the chats of a gap.
export const isPlanBehind = (state: FailedState, now: Date): boolean => {
  const told = new Set(state.told?.keys);
  const isOld = state.sources.length > 0 && now.getTime() - Date.parse(state.told?.at ?? '') > TELL_AGAIN_MS;
  const isGap = state.chatGap !== null && state.chatGap.waiting !== true;
  return isGap || isOld || worksAgain(state).length > 0 || state.sources.some((one) => !told.has(keyOf(one)));
};

const sentence = (one: FailedSource, since: string, reason: string): string => `since ${since}${one.exact ? '' : ' or earlier'}. Reason: ${reason}`;

// The whole sources first. The lines after `limit` are only a count.
const shortList = (sources: ReadonlyArray<FailedSource>, limit: number, line: (one: FailedSource) => string, more: (count: number) => string): ReadonlyArray<string> => {
  const ordered = [...sources.filter((one) => one.part === undefined), ...sources.filter((one) => one.part !== undefined)];
  const lines = ordered.slice(0, limit).map((one) => line(one));
  return sources.length > limit ? [...lines, more(sources.length - limit)] : lines;
};

// All sources failed for one reason: then the owner needs one line, with the time of the last one that failed.
const lastFailed = ({ sources, isAll }: Failed): FailedSource | undefined => {
  const reasons = new Set(sources.map((one) => plainReason(one.reason)));
  return isAll === true && sources.length > 1 && reasons.size === 1 ? sources.toSorted((one, other) => Date.parse(other.since) - Date.parse(one.since))[0] : undefined;
};

// The lines of the plan header, in words for the owner.
export const failedLines = (failed: Failed, zone: string): ReadonlyArray<string> => {
  const told = (one: FailedSource): string => {
    const local = localOf(one.since, zone);
    return sentence(one, `${local.day} ${local.time}`, reasonFor(one, one.reason));
  };
  const last = lastFailed(failed);
  if (last !== undefined) return [`- **Nothing was updated**, ${told(last)}`];
  return shortList(
    failed.sources,
    PLAN_LINES,
    (one) => `- **Not updated: ${shownNameOf(one)}**, ${told(one)}`,
    (count) => `- **Not updated:** and ${count} more.`
  );
};

// `isChatExact`: the digest names the new messages of each changed chat note, also those of the time in which the chats
// failed. Then the run needs no other time, unless it reads them again.
const gapLine = (gap: ChatGap | null, isChatExact: boolean): ReadonlyArray<string> => {
  if (gap === null || gap.waiting === true || (isChatExact && gap.again !== true)) return [];
  return [`- The chats work again. Read their messages after ${gap.readTo} in the day notes of \`Chats/\`, not only those after \`since\`.`];
};

// The section of the digest, after its title: a run with nothing new tells the owner too.
export const withFailedSources = (digest: string, state: FailedState, now: Date, isChatExact: boolean): string => {
  const working = worksAgain(state);
  const again = working.slice(0, DIGEST_LINES).map((source) => `- ${cut(source, DIGEST_NAME)} does not fail any more.`);
  const moreWork = working.length > DIGEST_LINES ? [`- And ${working.length - DIGEST_LINES} more do not fail now.`] : [];
  const failing = shortList(
    state.sources,
    DIGEST_LINES,
    (one) => `- ${cut(nameOf(one), DIGEST_NAME)} is not updated, ${sentence(one, one.since, one.reason)}`,
    (count) => `- And ${count} more are not updated.`
  );
  const lines = [...failing, ...again, ...moreWork, ...gapLine(state.chatGap, isChatExact)];
  if (lines.length === 0) return digest;
  const plan = isPlanBehind(state, now) ? ['', 'Do not stop this run as one with nothing new: make the plan.'] : [];
  const [title = '', ...rest] = digest.split('\n');
  return [title, '', '## Tell the owner: sources that failed', '', ...lines, ...plan, '', ...rest.slice(1)].join('\n');
};

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Record<string, unknown>;

const sourceFrom = (value: unknown): ReadonlyArray<FailedSource> => {
  const { kind, source, part, reason, since, exact, readTo, isKept: wasKept } = fieldsOf(value);
  const isWhole = typeof kind === 'string' && typeof source === 'string' && typeof reason === 'string' && isTime(since) && isTime(readTo);
  const more = { ...(typeof part === 'string' && { part }), ...(wasKept === true && { isKept: true as const }) };
  return isWhole ? [{ kind, source, ...more, reason, since, exact: exact === true, readTo }] : [];
};

const gapFrom = (value: unknown): ChatGap | null => {
  const fields = fieldsOf(value);
  const { readTo } = fields;
  return isTime(readTo) ? { readTo, ...toldIn(fields), ...(fields['again'] === true && { again: true }), ...(fields['waiting'] === true && { waiting: true }) } : null;
};

// A file that is damaged gives no state: the next update makes a new one.
export const parseFailedState = (text: string): FailedState | undefined => {
  const { at, sources, told, chatGap, isAll, asksAgain } = jsonFieldsOf(text);
  if (!isTime(at) || !Array.isArray(sources)) return undefined;
  const { at: toldAt, keys } = fieldsOf(told);
  const isTold = isTime(toldAt) && Array.isArray(keys);
  return {
    at,
    sources: sources.flatMap((one) => sourceFrom(one)),
    told: isTold ? { at: toldAt, keys: keys.filter((key) => typeof key === 'string') } : null,
    chatGap: gapFrom(chatGap),
    ...(isAll === true && { isAll: true }),
    ...(asksAgain === true && { asksAgain: true }),
  };
};

export const failedStateText = (state: FailedState): string => `${JSON.stringify(state, undefined, 2)}\n`;
