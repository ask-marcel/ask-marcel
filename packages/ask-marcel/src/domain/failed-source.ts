import { isTime } from './run-state.ts';
import type { Told } from './told.ts';
import { asClosed, asShown, isDue, toldIn } from './told.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { localOf } from './zone-time.ts';

// A source of the store that failed as a whole. The update of ask-marcel-office-sync passes over it and ends well, so the
// other sources go on, and only the problem file of that update names it. It stands still until it works again.
export type FailedSource = {
  readonly kind: string;
  readonly source: string;
  readonly reason: string;
  // The start of the first update that failed on it. Not `exact`: it failed already when the program looked first.
  readonly since: string;
  readonly exact: boolean;
  // Up to this time the runs before the failure read the source.
  readonly readTo: string;
};
type FailedRow = Pick<FailedSource, 'kind' | 'source' | 'reason'>;

// The chats work again after a failure. Their day notes come as news, but a run reads only the messages of a note after its
// last run. So one run must read them from `readTo`. The items of each other source come as news one by one.
// `again`: a scheduled run read them, and the owner did not continue it. Their notes are not news a second time.
type ChatGap = Told & { readonly readTo: string; readonly again?: true };

// `.marcel/failed-sources.json`. `at`: the start of the last full update that was read. `told`: what the last plan says.
export type FailedState = {
  readonly at: string;
  readonly sources: ReadonlyArray<FailedSource>;
  readonly told: { readonly at: string; readonly keys: ReadonlyArray<string> } | null;
  readonly chatGap: ChatGap | null;
};

// The run that asks. `startedAt`: the start of its collect. `cursor`: the end of the last run that closed. `pending`: the
// record of a scheduled run that the owner did not continue.
export type AskingRun = { readonly startedAt: string; readonly cursor: string; readonly pending: string };

const VERSION = 1;
// The row of a whole source has the name of the source as its item, and says at which step it failed.
const AT_STEP = /^failed at [^:]+: /;
const CHATS = 'chats';
const TELL_AGAIN_MS = 7 * 86_400_000;

// The rows of whole sources in `_runs/<stamp>/problems.jsonl` (ask-marcel-office-sync `docs/problems-file.md`).
export const failedRowsIn = (text: string): ReadonlyArray<FailedRow> =>
  text.split('\n').flatMap((line) => {
    const { version, source_kind: kind, source, list, item, message } = jsonFieldsOf(line);
    const isRow = version === VERSION && list === 'failed' && typeof kind === 'string' && typeof source === 'string' && item === source;
    return isRow && typeof message === 'string' && AT_STEP.test(message) ? { kind, source, reason: message.replace(AT_STEP, '').replaceAll(/\s+/g, ' ').trim() } : [];
  });

const keyOf = (one: Pick<FailedSource, 'kind' | 'source'>): string => `${one.kind}: ${one.source}`;

const earliest = (times: ReadonlyArray<string>): string => times.toSorted((one, other) => Date.parse(one) - Date.parse(other))[0] ?? '';

// The chats that failed before and work now leave a gap. A gap that no run read stays.
const gapAfter = (before: FailedState | undefined, rows: ReadonlyArray<FailedRow>): ChatGap | null => {
  if (rows.some((row) => row.kind === CHATS)) return null;
  const failed = before?.sources.find((one) => one.kind === CHATS);
  return failed === undefined ? (before?.chatGap ?? null) : { readTo: failed.readTo, shownIn: null, closed: false };
};

// After the update that started at `at`. A source that failed before keeps its first times. The update before this one
// (`before.at`) can be earlier than the cursor, and later when its run did not close: the earlier one counts.
export const nextState = (before: FailedState | undefined, at: string, rows: ReadonlyArray<FailedRow>, cursor: string): FailedState => {
  const known = new Map((before?.sources ?? []).map((one) => [keyOf(one), one]));
  const readTo = earliest([cursor, ...(before === undefined ? [] : [before.at])]);
  const sources = rows.map((row) => {
    const first = { since: at, exact: before !== undefined, readTo: row.kind === CHATS ? (before?.chatGap?.readTo ?? readTo) : readTo };
    const { since, exact, readTo: readBefore } = known.get(keyOf(row)) ?? first;
    return { ...row, since, exact, readTo: readBefore };
  });
  return { at, sources, told: before?.told ?? null, chatGap: gapAfter(before, rows) };
};

// The state without a gap that a run read and closed.
export const withoutReadGap = (state: FailedState, { startedAt, pending }: AskingRun): FailedState =>
  state.chatGap === null || isDue(state.chatGap, startedAt, pending) ? state : { ...state, chatGap: null };

export const shownGap = (state: FailedState, { startedAt, pending }: AskingRun): FailedState => {
  const { chatGap } = state;
  if (chatGap === null) return state;
  const isReadBefore = chatGap.closed && chatGap.shownIn !== startedAt;
  return { ...state, chatGap: { ...asShown(chatGap, startedAt, pending), ...(isReadBefore && { again: true }) } };
};

export const closedGap = (state: FailedState, startedAt: string): FailedState => (state.chatGap === null ? state : { ...state, chatGap: asClosed(state.chatGap, startedAt) });

export const toldState = (state: FailedState, at: string): FailedState => ({ ...state, told: { at, keys: state.sources.map((one) => keyOf(one)) } });

// The sources that the last plan names and that do not fail any more.
const worksAgain = (state: FailedState): ReadonlyArray<string> => {
  const failing = new Set(state.sources.map((one) => keyOf(one)));
  return (state.told?.keys ?? []).filter((key) => !failing.has(key)).map((key) => key.slice(key.indexOf(': ') + 2));
};

// Must a run make the plan again, also with nothing new? When the last plan does not name the sources that fail now, one
// time a week while one fails, and when the run must read the chats of a gap.
export const isPlanBehind = (state: FailedState, now: Date): boolean => {
  const told = new Set(state.told?.keys);
  const isOld = state.sources.length > 0 && now.getTime() - Date.parse(state.told?.at ?? '') > TELL_AGAIN_MS;
  return state.chatGap !== null || isOld || worksAgain(state).length > 0 || state.sources.some((one) => !told.has(keyOf(one)));
};

const sentence = (one: FailedSource, since: string): string => `since ${since}${one.exact ? '' : ' or earlier'}. Reason: ${one.reason}`;

// The lines of the plan header.
export const failedLines = (sources: ReadonlyArray<FailedSource>, zone: string): ReadonlyArray<string> =>
  sources.map((one) => {
    const local = localOf(one.since, zone);
    const since = `${local.day} ${local.time}`;
    return `- **Not updated: ${one.source}**, ${sentence(one, since)}`;
  });

// `isChatExact`: the digest names the new messages of each changed chat note, also those of the time in which the chats
// failed. Then the run needs no other time, unless it reads them again.
const gapLine = (gap: ChatGap | null, isChatExact: boolean): ReadonlyArray<string> => {
  if (gap === null || (isChatExact && gap.again !== true)) return [];
  return [`- The chats work again. Read their messages after ${gap.readTo} in the day notes of \`Chats/\`, not only those after \`since\`.`];
};

// The section of the digest, after its title: a run with nothing new tells the owner too.
export const withFailedSources = (digest: string, state: FailedState, now: Date, isChatExact: boolean): string => {
  const again = worksAgain(state).map((source) => `- ${source} does not fail any more.`);
  const failing = state.sources.map((one) => `- ${one.source} is not updated, ${sentence(one, one.since)}`);
  const lines = [...failing, ...again, ...gapLine(state.chatGap, isChatExact)];
  if (lines.length === 0) return digest;
  const plan = isPlanBehind(state, now) ? ['', 'Do not stop this run as one with nothing new: make the plan.'] : [];
  const [title = '', ...rest] = digest.split('\n');
  return [title, '', '## Tell the owner: sources that failed', '', ...lines, ...plan, '', ...rest.slice(1)].join('\n');
};

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Record<string, unknown>;

const sourceFrom = (value: unknown): ReadonlyArray<FailedSource> => {
  const { kind, source, reason, since, exact, readTo } = fieldsOf(value);
  const isWhole = typeof kind === 'string' && typeof source === 'string' && typeof reason === 'string' && isTime(since) && isTime(readTo);
  return isWhole ? [{ kind, source, reason, since, exact: exact === true, readTo }] : [];
};

const gapFrom = (value: unknown): ChatGap | null => {
  const fields = fieldsOf(value);
  const { readTo } = fields;
  return isTime(readTo) ? { readTo, ...toldIn(fields), ...(fields['again'] === true && { again: true }) } : null;
};

// A file that is damaged gives no state: the next update makes a new one.
export const parseFailedState = (text: string): FailedState | undefined => {
  const { at, sources, told, chatGap } = jsonFieldsOf(text);
  if (!isTime(at) || !Array.isArray(sources)) return undefined;
  const { at: toldAt, keys } = fieldsOf(told);
  const isTold = isTime(toldAt) && Array.isArray(keys);
  return {
    at,
    sources: sources.flatMap((one) => sourceFrom(one)),
    told: isTold ? { at: toldAt, keys: keys.filter((key) => typeof key === 'string') } : null,
    chatGap: gapFrom(chatGap),
  };
};

export const failedStateText = (state: FailedState): string => `${JSON.stringify(state, undefined, 2)}\n`;
