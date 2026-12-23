import type { SyncedSource } from './synced-source.ts';

// A source that failed, or with `part` one part of it: a library of a site or a OneDrive, a channel of a team, or a chat.
export type FailedRow = { readonly kind: string; readonly source: string; readonly part?: string; readonly reason: string };
type Named = Pick<FailedRow, 'kind' | 'source' | 'part'>;

// The word for a part, and the start of the cause that ask-marcel-office-sync gives for a part that it cannot read at all.
const PARTS: Readonly<Partial<Record<string, { readonly word: string; readonly start: string }>>> = {
  site: { word: 'library', start: 'its documents could not be listed: ' },
  team: { word: 'channel', start: 'its posts could not be listed: ' },
  chats: { word: 'chat', start: 'its messages could not be read: ' },
};

const oneLine = (text: string): string => text.replaceAll(/\s+/g, ' ').trim();

// The row of a part that failed as a whole. A single file or message that failed is no such part.
export const partRow = ({ kind, source, part, reason }: Required<FailedRow>): ReadonlyArray<FailedRow> => {
  const start = PARTS[kind]?.start;
  return start !== undefined && reason.startsWith(start) ? [{ kind, source, part, reason: oneLine(reason.slice(start.length)) }] : [];
};

export const nameOf = ({ kind, source, part }: Named): string => (part === undefined ? source : `${source}, ${PARTS[kind]?.word ?? 'part'} ${part}`);
export const keyOf = (one: Named): string => `${one.kind}: ${nameOf(one)}`;

// Is one key the source of which the other one is a part?
export const isPartOf = (part: string, whole: string): boolean => Object.values(PARTS).some((one) => part.startsWith(`${whole}, ${one?.word} `));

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
  const merged = rows.map((row) => (row.part !== undefined && isAllFailed(row) ? { kind: row.kind, source: row.source, reason: row.reason } : row));
  const named = new Map(merged.map((row) => [keyOf(row), row]));
  return named.values().toArray();
};
