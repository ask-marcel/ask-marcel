import { isTime } from './run-state.ts';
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
};
type FailedRow = Pick<FailedSource, 'kind' | 'source' | 'reason'>;

// `.marcel/failed-sources.json`. `at`: the start of the last full update that was read. `told`: what the last plan says.
export type FailedState = {
  readonly at: string;
  readonly sources: ReadonlyArray<FailedSource>;
  readonly told: { readonly at: string; readonly keys: ReadonlyArray<string> } | null;
};

const VERSION = 1;
// The row of a whole source has the name of the source as its item, and says at which step it failed.
const AT_STEP = /^failed at [^:]+: /;
const TELL_AGAIN_MS = 7 * 86_400_000;

// The rows of whole sources in `_runs/<stamp>/problems.jsonl` (ask-marcel-office-sync `docs/problems-file.md`).
export const failedRowsIn = (text: string): ReadonlyArray<FailedRow> =>
  text.split('\n').flatMap((line) => {
    const { version, source_kind: kind, source, list, item, message } = jsonFieldsOf(line);
    const isRow = version === VERSION && list === 'failed' && typeof kind === 'string' && typeof source === 'string' && item === source;
    return isRow && typeof message === 'string' && AT_STEP.test(message) ? { kind, source, reason: message.replace(AT_STEP, '').replaceAll(/\s+/g, ' ').trim() } : [];
  });

const keyOf = (one: Pick<FailedSource, 'kind' | 'source'>): string => `${one.kind}: ${one.source}`;

// After the update that started at `at`. A source that failed before keeps its first time.
export const nextState = (before: FailedState | undefined, at: string, rows: ReadonlyArray<FailedRow>): FailedState => {
  const known = new Map((before?.sources ?? []).map((one) => [keyOf(one), one]));
  const sources = rows.map((row) => {
    const { since, exact } = known.get(keyOf(row)) ?? { since: at, exact: before !== undefined };
    return { ...row, since, exact };
  });
  return { at, sources, told: before?.told ?? null };
};

export const toldState = (state: FailedState, at: string): FailedState => ({ ...state, told: { at, keys: state.sources.map((one) => keyOf(one)) } });

// The sources that the last plan names and that do not fail any more.
const worksAgain = (state: FailedState): ReadonlyArray<string> => {
  const failing = new Set(state.sources.map((one) => keyOf(one)));
  return (state.told?.keys ?? []).filter((key) => !failing.has(key)).map((key) => key.slice(key.indexOf(': ') + 2));
};

// Must a run make the plan again, also with nothing new? When the last plan does not name the sources that fail now, and
// one time a week while one fails.
export const isPlanBehind = (state: FailedState, now: Date): boolean => {
  const told = new Set(state.told?.keys);
  const isOld = state.sources.length > 0 && now.getTime() - Date.parse(state.told?.at ?? '') > TELL_AGAIN_MS;
  return isOld || worksAgain(state).length > 0 || state.sources.some((one) => !told.has(keyOf(one)));
};

const sentence = (one: FailedSource, since: string): string => `since ${since}${one.exact ? '' : ' or earlier'}. Reason: ${one.reason}`;

// The lines of the plan header.
export const failedLines = (sources: ReadonlyArray<FailedSource>, zone: string): ReadonlyArray<string> =>
  sources.map((one) => {
    const local = localOf(one.since, zone);
    const since = `${local.day} ${local.time}`;
    return `- **Not updated: ${one.source}**, ${sentence(one, since)}`;
  });

// The section of the digest, after its title: a run with nothing new tells the owner too.
export const withFailedSources = (digest: string, state: FailedState, now: Date): string => {
  const again = worksAgain(state).map((source) => `- ${source} does not fail any more.`);
  const lines = [...state.sources.map((one) => `- ${one.source} is not updated, ${sentence(one, one.since)}`), ...again];
  if (lines.length === 0) return digest;
  const plan = isPlanBehind(state, now) ? ['', 'The last plan does not say this: make the plan in this run, also with no other news.'] : [];
  const [title = '', ...rest] = digest.split('\n');
  return [title, '', '## Tell the owner: sources that failed', '', ...lines, ...plan, '', ...rest.slice(1)].join('\n');
};

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Record<string, unknown>;

const sourceFrom = (value: unknown): ReadonlyArray<FailedSource> => {
  const { kind, source, reason, since, exact } = fieldsOf(value);
  const isWhole = typeof kind === 'string' && typeof source === 'string' && typeof reason === 'string' && isTime(since);
  return isWhole ? [{ kind, source, reason, since, exact: exact === true }] : [];
};

// A file that is damaged gives no state: the next update makes a new one.
export const parseFailedState = (text: string): FailedState | undefined => {
  const { at, sources, told } = jsonFieldsOf(text);
  if (!isTime(at) || !Array.isArray(sources)) return undefined;
  const { at: toldAt, keys } = fieldsOf(told);
  const isTold = isTime(toldAt) && Array.isArray(keys);
  return { at, sources: sources.flatMap((one) => sourceFrom(one)), told: isTold ? { at: toldAt, keys: keys.filter((key) => typeof key === 'string') } : null };
};

export const failedStateText = (state: FailedState): string => `${JSON.stringify(state, undefined, 2)}\n`;
