import type { SyncedSource } from './synced-source.ts';

// A source that failed, or with `part` one part of it: `library <name>` of a site or a OneDrive, `channel <name>` of a team,
// or `chat <name>`.
export type FailedRow = { readonly kind: string; readonly source: string; readonly part?: string; readonly reason: string };
type Named = Pick<FailedRow, 'kind' | 'source' | 'part'>;

// The cause that ask-marcel-office-sync gives for a part that it cannot read at all, and the word for that part.
const CAUSES: ReadonlyArray<{ readonly kind: string; readonly start: string; readonly word: string }> = [
  { kind: 'site', start: 'its documents could not be listed: ', word: 'library' },
  { kind: 'team', start: 'its posts could not be listed: ', word: 'channel' },
  { kind: 'chats', start: 'its messages could not be read: ', word: 'chat' },
];
const PART_AFTER_SOURCE = /^, (?:library|channel|chat) /;

// The row of a part that failed as a whole. A single file or message that failed is no such part.
export const partRow = ({ kind, source, part, reason }: Required<FailedRow>): ReadonlyArray<FailedRow> =>
  CAUSES.filter((cause) => cause.kind === kind && reason.startsWith(cause.start)).map(({ start, word }) => ({
    kind,
    source,
    part: `${word} ${part}`,
    reason: reason.slice(start.length).replaceAll(/\s+/g, ' ').trim(),
  }));

export const nameOf = ({ source, part }: Named): string => (part === undefined ? source : `${source}, ${part}`);
export const keyOf = (one: Named): string => `${one.kind}: ${nameOf(one)}`;

// Is the first key a part of the source with the second one?
export const isPartOf = (part: string, whole: string): boolean => part.startsWith(whole) && PART_AFTER_SOURCE.test(part.slice(whole.length));

const isSame = (one: Named, synced: SyncedSource): boolean => one.kind === synced.kind && one.source === synced.name;

// Does the store still keep this source, or this part of it?
export const isKept = (one: Named, kept: ReadonlyArray<SyncedSource>): boolean =>
  kept.some((source) => isSame(one, source) && (one.part === undefined || source.parts.includes(one.part)));

// The rows with one row for a source whose parts all failed, and each name one time.
export const wholeRows = (rows: ReadonlyArray<FailedRow>, kept: ReadonlyArray<SyncedSource>): ReadonlyArray<FailedRow> => {
  const failing = new Set(rows.map((row) => keyOf(row)));
  const isAllFailed = ({ kind, source }: FailedRow): boolean => {
    const same = kept.filter((one) => isSame({ kind, source }, one));
    return same.length > 0 && same.every((one) => one.parts.every((part) => failing.has(keyOf({ kind, source, part }))));
  };
  const merged = rows.map((row) => (isAllFailed(row) ? { kind: row.kind, source: row.source, reason: row.reason } : row));
  const named = new Map(merged.map((row) => [keyOf(row), row]));
  return named.values().toArray();
};
