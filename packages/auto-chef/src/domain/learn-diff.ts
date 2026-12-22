import type { IndexedMessage } from './message-index.ts';
import type { DraftShot, MoveShot } from './snapshot-input.ts';

// Plain facts for the learn loop, with no model: what the owner did with what the run proposed.
export type DraftFact = {
  readonly kind: 'draft-changed' | 'draft-sent' | 'draft-sent-as-drafted' | 'draft-deleted' | 'draft-missing' | 'no-sure-match';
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
  | { readonly kind: 'missing' }
  | { readonly kind: 'no-sure-match' };

const DELETED: DraftMatch = { kind: 'deleted' };
// Not in the index at all: the owner can have deleted it for good, or the store has a gap. Nobody can say which.
const MISSING: DraftMatch = { kind: 'missing' };
const DELETED_FOLDER = 'Deleted Items';

// When the snapshot with the draft was taken, and if it is the last one.
type Taken = { readonly takenAt: number; readonly isOfLastRun: boolean };
const SUBJECT_MS = 7 * 86_400_000;

const sameAddresses = (left: ReadonlyArray<string>, right: ReadonlyArray<string>): boolean => left.length === right.length && left.every((one) => right.includes(one));

// With no key in the index, a sent mail with the same subject after the snapshot. When two drafts have
// that subject, the recipients must match too, and two drafts with the same recipients give no sure match. Over many
// days, a subject such as "Re: offer" comes back. So for a draft of an older run the recipients must always match, and
// the mail must be of the first 7 days.
const bySubject = (draft: DraftShot, drafts: ReadonlyArray<DraftShot>, index: ReadonlyArray<IndexedMessage>, { takenAt, isOfLastRun }: Taken): DraftMatch => {
  const twins = drafts.filter((other) => other.id !== draft.id && other.subject === draft.subject);
  if (twins.some((twin) => sameAddresses(twin.to, draft.to))) return { kind: 'no-sure-match' };
  const isInTime = (at: number): boolean => at >= takenAt && (isOfLastRun || at <= takenAt + SUBJECT_MS);
  const sent = index.filter((message) => message.direction === 'sent' && message.subject === draft.subject && isInTime(Date.parse(message.utc)));
  const found = sent.find((message) => (isOfLastRun && twins.length === 0) || sameAddresses(message.to, draft.to));
  return found === undefined ? MISSING : { kind: 'sent', message: found };
};

export const matchDraft = (draft: DraftShot, drafts: ReadonlyArray<DraftShot>, index: ReadonlyArray<IndexedMessage>, taken: Taken): DraftMatch => {
  const same = index.filter((message) => message.key === draft.internetMessageId);
  const sent = same.find((message) => message.direction === 'sent');
  if (sent !== undefined) return { kind: 'sent', message: sent };
  const kept = same.find((message) => message.direction === 'draft');
  if (kept === undefined) return bySubject(draft, drafts, index, taken);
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

const KIND_WITH_NO_MESSAGE = { deleted: 'draft-deleted', missing: 'draft-missing', 'no-sure-match': 'no-sure-match' } as const;
export type NoMessage = Extract<DraftMatch, { readonly kind: keyof typeof KIND_WITH_NO_MESSAGE }>;

// A draft with no message to compare: deleted, missing, or no sure match.
export const missingFact = (draft: DraftShot, match: NoMessage): DraftFact => factOf(KIND_WITH_NO_MESSAGE[match.kind], draft, NO_LINES);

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
