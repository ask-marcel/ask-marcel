import { plainReason } from './plain-reason.ts';
import type { WholePlace } from './problem-file.ts';
import type { SyncedSource } from './synced-source.ts';
import { oneLine } from './synced-source.ts';

// A source that failed, or with `part` one part of it: `library <name>` of a site or a OneDrive, `channel <name>` of a team,
// `chat <name>`, or one of the parts below that the state file of the store does not list (`folder <name>` of the mailbox).
export type FailedRow = { readonly kind: string; readonly source: string; readonly part?: string; readonly reason: string; readonly id?: string };
type Named = Pick<FailedRow, 'kind' | 'source' | 'part'>;

// The cause that ask-marcel-office-sync gives for a part that it cannot read at all, and the word for that part.
const CAUSES: ReadonlyArray<{ readonly kind: string; readonly start: string; readonly word: string }> = [
  { kind: 'site', start: 'its documents could not be listed: ', word: 'library' },
  { kind: 'team', start: 'its posts could not be listed: ', word: 'channel' },
  { kind: 'chats', start: 'its messages could not be read: ', word: 'chat' },
];

// The other parts: their cause, or for the agenda their file, and their name from the item of the row.
const CUT_CHATS = 'the chats that Teams does not list';
const CUT_CHATS_CAUSE = 'Teams said that there are more chats';
type Other = { readonly kind: string; readonly start: string; readonly item?: string; readonly keepsStart?: true; readonly nameOf: (item: string) => string };
const OTHERS: ReadonlyArray<Other> = [
  { kind: 'mailbox', start: 'its new mail was not read, and the next run asks again: ', nameOf: (item) => item },
  { kind: 'mailbox', start: 'the folders inside it were not listed, and the next run asks again: ', nameOf: (item) => item.replace(/^folder /, 'folders inside ') },
  { kind: 'mailbox', start: 'it stopped, and the next run goes on from there: ', nameOf: (item) => item },
  { kind: 'calendar', start: '', item: '_agenda.jsonl', nameOf: () => 'the list of your meetings' },
  { kind: 'chats', start: CUT_CHATS_CAUSE, keepsStart: true, nameOf: () => CUT_CHATS },
];

// The causes of a single file, message, page or card. Such an item has no line.
const ITEM_CAUSES: ReadonlyArray<string> = [
  'its headers could not be read: ',
  'its note did not get its ids: ',
  'its pictures could not be saved: ',
  'the pictures could not be read: ',
  'its replies could not be read: ',
  'the name of a person on this card could not be read: ',
  'the names of its labels could not be read: ',
  'the library cannot read this file: ',
];
const KNOWN_CAUSES = [...CAUSES.map(({ start }) => start), ...ITEM_CAUSES];
// A cause of ask-marcel-office-sync itself, in this form, that this version does not know: it is told, and never dropped.
const UNKNOWN_CAUSE = /^(?:its|the) [^:]+ (?:could not|cannot|was not|were not|did not) [^:]*:/;

const LISTED_PART = /^(?:library|channel|chat) /;
const PART_AFTER_SOURCE = new RegExp(`^, (?:(?:library|channel|chat|folder|folders inside|part) |the search for mail |the list of your meetings$|${CUT_CHATS}$)`);

type PartRow = Required<Omit<FailedRow, 'id'>>;
const startOf = ({ kind, part, reason }: PartRow): { readonly part: string; readonly length: number } | undefined => {
  const listed = CAUSES.find((cause) => cause.kind === kind && reason.startsWith(cause.start));
  if (listed !== undefined) return { part: `${listed.word} ${oneLine(part)}`, length: listed.start.length };
  const other = OTHERS.find((one) => one.kind === kind && reason.startsWith(one.start) && (one.item === undefined || one.item === part));
  if (other !== undefined) return { part: other.nameOf(oneLine(part)), length: other.keepsStart === true ? 0 : other.start.length };
  return undefined;
};

const unknownOf = ({ source, part, reason }: PartRow): { readonly part: string; readonly length: number } | undefined => {
  const start = KNOWN_CAUSES.some((cause) => reason.startsWith(cause)) ? undefined : UNKNOWN_CAUSE.exec(reason)?.[0];
  return start === undefined ? undefined : { part: part === source ? 'part of it' : `part ${oneLine(part)}`, length: start.length };
};

// The row of a part that failed as a whole. A single file or message that failed is no such part.
export const partRow = (row: PartRow): ReadonlyArray<FailedRow> => {
  const found = startOf(row) ?? unknownOf(row);
  return found === undefined ? [] : [{ kind: row.kind, source: oneLine(row.source), part: found.part, reason: oneLine(row.reason.slice(found.length)) }];
};

// An update names a cut list of chats one time, and then no more while it stays so. It does not "work again".
export const isToldOnce = (key: string): boolean => key.endsWith(`, ${CUT_CHATS}`);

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

const isListed = ({ part }: Named): boolean => part !== undefined && LISTED_PART.test(part);

// Does the store still keep this source, or this part of it? A part that its state file does not list goes with its source.
export const isKept = (one: Named, kept: ReadonlyArray<SyncedSource>): boolean =>
  kept.some((source) => isSame(one, source) && (!isListed(one) || source.parts.includes(one.part ?? '')));

const byKey = (rows: ReadonlyArray<FailedRow>): ReadonlyArray<FailedRow> => new Map(rows.map((row) => [keyOf(row), row])).values().toArray();

// The rows with one row for a source whose parts all failed for one reason, and each name one time.
export const wholeRows = (found: ReadonlyArray<FailedRow>, kept: ReadonlyArray<SyncedSource>): ReadonlyArray<FailedRow> => {
  const rows = byKey(found);
  const isWhole = ({ kind, source, part: name }: FailedRow): boolean => {
    if (name !== undefined && !isListed({ kind, source, part: name })) return false;
    const own = rows.filter((row) => row.kind === kind && row.source === source && (row.part === undefined || isListed(row)));
    const parts = new Set(own.map((row) => row.part));
    const same = kept.filter((one) => isSame({ kind, source }, one));
    const reasons = new Set(own.map((row) => plainReason(row.reason)));
    return reasons.size === 1 && same.length > 0 && same.every((one) => one.parts.every((part) => parts.has(part)));
  };
  return byKey(rows.map((row) => (isWhole(row) ? { kind: row.kind, source: row.source, reason: row.reason } : row)));
};
