import { plainReason } from './plain-reason.ts';
import type { WholePlace } from './problem-file.ts';
import type { SyncedSource } from './synced-source.ts';
import { oneLine } from './synced-source.ts';

// A source that failed, or with `part` one part of it: `library <name>` of a site or a OneDrive, `channel <name>` of a team,
// or `chat <name>`.
export type FailedRow = { readonly kind: string; readonly source: string; readonly part?: string; readonly reason: string; readonly id?: string };
type Named = Pick<FailedRow, 'kind' | 'source' | 'part'>;

// The cause that ask-marcel-office-sync gives for a part that it cannot read at all, and the word for that part.
const CAUSES: ReadonlyArray<{ readonly kind: string; readonly start: string; readonly word: string }> = [
  { kind: 'site', start: 'its documents could not be listed: ', word: 'library' },
  { kind: 'team', start: 'its posts could not be listed: ', word: 'channel' },
  { kind: 'chats', start: 'its messages could not be read: ', word: 'chat' },
];
const PART_AFTER_SOURCE = /^, (?:library|channel|chat) /;

// The row of a part that failed as a whole. A single file or message that failed is no such part.
export const partRow = ({ kind, source, part, reason }: Required<Omit<FailedRow, 'id'>>): ReadonlyArray<FailedRow> =>
  CAUSES.filter((cause) => cause.kind === kind && reason.startsWith(cause.start)).map(({ start, word }) => ({
    kind,
    source: oneLine(source),
    part: `${word} ${oneLine(part)}`,
    reason: oneLine(reason.slice(start.length)),
  }));

// The part that a full chat or channel is, by the words of the list with no access.
export const refusedPart = ({ sourceKind, source, place }: WholePlace): Named => {
  const word = CAUSES.find((cause) => cause.kind === sourceKind)?.word ?? sourceKind;
  return { kind: sourceKind, source: oneLine(source), part: `${word} ${oneLine(place)}` };
};

export const nameOf = ({ source, part }: Named): string => (part === undefined ? source : `${source}, ${part}`);

// The name for the plan: its signs are no markdown, and a long one is cut.
const MAX_NAME = 60;
export const cut = (name: string, max: number): string => {
  const signs = [...name];
  return signs.length > max ? `${signs.slice(0, max).join('')}...` : name;
};
const shown = (name: string): string => cut(name, MAX_NAME).replaceAll(/[\\`*_[\]<>|~]/g, String.raw`\$&`);
export const shownNameOf = ({ kind, source, part }: Named): string => nameOf({ kind, source: shown(source), ...(part !== undefined && { part: shown(part) }) });

export const keyOf = (one: Named): string => `${one.kind}: ${nameOf(one)}`;

// Is the first key a part of the source with the second one?
export const isPartOf = (part: string, whole: string): boolean => part.startsWith(whole) && PART_AFTER_SOURCE.test(part.slice(whole.length));

const isSame = (one: Named, synced: SyncedSource): boolean => one.kind === synced.kind && one.source === synced.name;

// Does the store still keep this source, or this part of it?
export const isKept = (one: Named, kept: ReadonlyArray<SyncedSource>): boolean =>
  kept.some((source) => isSame(one, source) && (one.part === undefined || source.parts.includes(one.part)));

const byKey = (rows: ReadonlyArray<FailedRow>): ReadonlyArray<FailedRow> => new Map(rows.map((row) => [keyOf(row), row])).values().toArray();

// The rows with one row for a source whose parts all failed for one reason, and each name one time.
export const wholeRows = (found: ReadonlyArray<FailedRow>, kept: ReadonlyArray<SyncedSource>): ReadonlyArray<FailedRow> => {
  const rows = byKey(found);
  const isWhole = ({ kind, source }: FailedRow): boolean => {
    const own = rows.filter((row) => row.kind === kind && row.source === source);
    const parts = new Set(own.map((row) => row.part));
    const same = kept.filter((one) => isSame({ kind, source }, one));
    const reasons = new Set(own.map((row) => plainReason(row.reason)));
    return reasons.size === 1 && same.length > 0 && same.every((one) => one.parts.every((part) => parts.has(part)));
  };
  return byKey(rows.map((row) => (isWhole(row) ? { kind: row.kind, source: row.source, reason: row.reason } : row)));
};
