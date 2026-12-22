import type { IndexedMessage } from './message-index.ts';
import type { DraftShot, MoveShot } from './snapshot-input.ts';

// Plain facts for the learn loop, with no model: what the owner did with what the run proposed.
export type DraftFact = {
  readonly kind: 'draft-changed' | 'draft-sent' | 'draft-sent-as-drafted' | 'draft-deleted' | 'no-sure-match';
  readonly id: string;
  readonly subject: string;
  readonly removed: ReadonlyArray<string>;
  readonly added: ReadonlyArray<string>;
};
export type MoveFact = { readonly kind: 'move-changed'; readonly key: string; readonly subject: string; readonly proposed: string; readonly now: string };

// Where the draft is now. `sent` and `unsent` carry the message whose text diff compares.
export type DraftMatch =
  | { readonly kind: 'sent'; readonly message: IndexedMessage }
  | { readonly kind: 'unsent'; readonly message: IndexedMessage }
  | { readonly kind: 'deleted' }
  | { readonly kind: 'no-sure-match' };

const DELETED: DraftMatch = { kind: 'deleted' };
const DELETED_FOLDER = 'Deleted Items';

const sameAddresses = (left: ReadonlyArray<string>, right: ReadonlyArray<string>): boolean => left.length === right.length && left.every((one) => right.includes(one));

// With no key in the index, a sent mail with the same subject after the snapshot. When two drafts have
// that subject, the recipients must match too, and two drafts with the same recipients give no sure match.
const bySubject = (draft: DraftShot, drafts: ReadonlyArray<DraftShot>, index: ReadonlyArray<IndexedMessage>, takenAt: number): DraftMatch => {
  const twins = drafts.filter((other) => other.id !== draft.id && other.subject === draft.subject);
  if (twins.some((twin) => sameAddresses(twin.to, draft.to))) return { kind: 'no-sure-match' };
  const sent = index.filter((message) => message.direction === 'sent' && message.subject === draft.subject && Date.parse(message.utc) >= takenAt);
  const found = sent.find((message) => twins.length === 0 || sameAddresses(message.to, draft.to));
  return found === undefined ? DELETED : { kind: 'sent', message: found };
};

export const matchDraft = (draft: DraftShot, drafts: ReadonlyArray<DraftShot>, index: ReadonlyArray<IndexedMessage>, takenAt: number): DraftMatch => {
  const same = index.filter((message) => message.key === draft.internetMessageId);
  const sent = same.find((message) => message.direction === 'sent');
  if (sent !== undefined) return { kind: 'sent', message: sent };
  const kept = same.find((message) => message.direction === 'draft');
  if (kept === undefined) return bySubject(draft, drafts, index, takenAt);
  return kept.folder === DELETED_FOLDER ? DELETED : { kind: 'unsent', message: kept };
};

// The lines of a mail body, trimmed, with no empty line, up to the first line of the signature.
const linesOf = (text: string, signature: string): ReadonlyArray<string> => {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  const end = lines.findIndex((line) => signature !== '' && line.startsWith(signature));
  return end === -1 ? lines : lines.slice(0, end);
};

export const lineDiff = (before: string, after: string, signature: string): Pick<DraftFact, 'removed' | 'added'> => {
  const [old, now] = [linesOf(before, signature), linesOf(after, signature)];
  return { removed: old.filter((line) => !now.includes(line)), added: now.filter((line) => !old.includes(line)) };
};

type Lines = Pick<DraftFact, 'removed' | 'added'>;
const NO_LINES: Lines = { removed: [], added: [] };

const factOf = (kind: DraftFact['kind'], draft: DraftShot, lines: Lines): DraftFact => ({ kind, id: draft.id, subject: draft.subject, ...lines });

// A draft with no message to compare: deleted, or no sure match.
export const missingFact = (draft: DraftShot, match: Extract<DraftMatch, { readonly kind: 'deleted' | 'no-sure-match' }>): DraftFact =>
  factOf(match.kind === 'deleted' ? 'draft-deleted' : 'no-sure-match', draft, NO_LINES);

// `text` is the text of the matched message now. An unsent draft that the owner did not change gives no fact.
export const textFact = (draft: DraftShot, match: Extract<DraftMatch, { readonly kind: 'sent' | 'unsent' }>, text: string, signature: string): DraftFact | undefined => {
  const lines = lineDiff(draft.text, text, signature);
  const same = lines.removed.length + lines.added.length === 0;
  if (match.kind === 'unsent') return same ? undefined : factOf('draft-changed', draft, lines);
  return factOf(same ? 'draft-sent-as-drafted' : 'draft-sent', draft, lines);
};

// A proposed move whose message is now in a different folder: the owner did not agree. A message that is gone gives no
// fact, and a mail with a copy in Sent Items is where the run put it when one of its copies is there.
export const moveFacts = (moves: ReadonlyArray<MoveShot>, index: ReadonlyArray<IndexedMessage>): ReadonlyArray<MoveFact> =>
  moves.flatMap((move) => {
    const copies = index.filter((one) => one.key === move.key);
    const message = copies.find((copy) => copy.direction === 'received') ?? copies.at(0);
    return message === undefined || copies.some((copy) => copy.folder === move.folder)
      ? []
      : { kind: 'move-changed', key: move.key, subject: move.subject, proposed: move.folder, now: message.folder };
  });
