import { isInDeletedItems } from './deleted-folder.ts';
import type { IndexedMessage } from './message-index.ts';

export type ChangeGroup = 'news' | 'owner';
export type FieldChange = { readonly field: string; readonly before: string; readonly after: string };

// One row of `changes.jsonl`. News is what other people did, to triage and plan. Owner changes go to the learn loop.
export type MailChange = {
  readonly source: 'mail';
  readonly group: ChangeGroup;
  readonly kind: 'new' | 'changed' | 'removed';
  readonly key: string;
  readonly at: string;
  readonly from: string;
  readonly subject: string;
  readonly folder: string;
  readonly note: string;
  readonly changes: ReadonlyArray<FieldChange>;
  readonly maybeOlder?: true;
};
// `maybeOwn`: the run wrote this item, and its note does not say when it changed last. Somebody else can have changed it
// after the write.
export type FileChange = {
  readonly source: 'file';
  readonly group: 'news';
  readonly kind: 'changed';
  readonly path: string;
  readonly at: string;
  readonly maybeOwn?: true;
  // The note came with a late source of the first copy, and nothing tells if its item is news (`late-source.ts`).
  readonly maybeOlder?: true;
  // The file is older than the last plan, and the update copied it again or for the first time (`older-files.ts`).
  readonly copiedAgain?: true;
  // A file of an older mail that an earlier update could not get (`late-mail-file.ts`).
  readonly cameLate?: true;
  // The name of its source, when the folder has another one: `Sales` for `Teams/Sales-4f1c09ab`.
  readonly sourceName?: string;
  // Which messages of a chat day note the run reads (`chat-news.ts`).
  readonly messages?: string;
};
// A file that a script plugin wrote in its output folder after the cursor: news of that plugin. `path` is from the output folder.
export type PluginChange = { readonly source: 'plugin'; readonly group: 'news'; readonly kind: 'changed'; readonly plugin: string; readonly path: string; readonly at: string };
export type Change = MailChange | FileChange | PluginChange;

const WATCHED = ['folder', 'flag', 'categories', 'importance'] as const;
const OWNER_DIRECTIONS: ReadonlySet<string> = new Set(['sent', 'draft']);

const valueOf = (message: IndexedMessage, field: (typeof WATCHED)[number]): string => [message[field]].flat().join(', ');

const fieldChanges = (before: IndexedMessage, after: IndexedMessage): ReadonlyArray<FieldChange> =>
  WATCHED.flatMap((field) => (valueOf(before, field) === valueOf(after, field) ? [] : { field, before: valueOf(before, field), after: valueOf(after, field) }));

const mailChange = (message: IndexedMessage, kind: MailChange['kind'], group: ChangeGroup, changes: ReadonlyArray<FieldChange> = []): MailChange => ({
  source: 'mail',
  group,
  kind,
  key: message.key,
  at: message.utc,
  from: message.from,
  subject: message.subject,
  folder: message.folder,
  note: message.note,
  changes,
});

// A new message from another person is news. A message that the owner sent or saved, and each move,
// flag, category or removal (the owner or the rules of the mailbox did it), is an owner change.
const nowChange = (was: IndexedMessage | undefined, message: IndexedMessage): ReadonlyArray<MailChange> => {
  if (was === undefined) return [mailChange(message, 'new', OWNER_DIRECTIONS.has(message.direction) ? 'owner' : 'news')];
  const changes = fieldChanges(was, message);
  return changes.length === 0 ? [] : [mailChange(message, 'changed', 'owner', changes)];
};

// The message of the snapshot that each message of the index was. One key can have more than one copy: a mail to
// oneself, or to a list that one is on, is in Sent Items and in the Inbox. A copy in the same folder is the same copy;
// then the copies that are left are paired in their order, so that a move of one copy is one change.
const earlierOf = (snapshot: ReadonlyArray<IndexedMessage>, index: ReadonlyArray<IndexedMessage>): ReadonlyMap<IndexedMessage, IndexedMessage> => {
  const left = Map.groupBy(snapshot, (message) => message.key);
  const earlier = new Map<IndexedMessage, IndexedMessage>();
  const take = (message: IndexedMessage, isSame: (was: IndexedMessage) => boolean): void => {
    const copies = left.get(message.key) ?? [];
    const at = earlier.has(message) ? -1 : copies.findIndex((was) => isSame(was));
    const was = at === -1 ? undefined : copies.splice(at, 1).at(0);
    if (was !== undefined) earlier.set(message, was);
  };
  for (const message of index) take(message, (was) => was.folder === message.folder);
  for (const message of index) take(message, () => true);
  return earlier;
};

// The messages of the snapshot that are no longer in the index. With a prune limit (`prunedBefore`, a time), a removed
// message older than the limit was pruned by ask-marcel-office-sync: it is not a change of the owner. A mail that was in Deleted Items
// already is `emptied`: the owner deleted it before, and there is nothing more to learn from it.
const removedOf = (
  snapshot: ReadonlyArray<IndexedMessage>,
  found: ReadonlySet<IndexedMessage>,
  prunedBefore: number | undefined
): { readonly removed: ReadonlyArray<IndexedMessage>; readonly pruned: number; readonly emptied: number } => {
  const gone = snapshot.filter((message) => !found.has(message));
  const kept = prunedBefore === undefined ? gone : gone.filter((message) => Date.parse(message.utc) >= prunedBefore);
  const removed = kept.filter((message) => !isInDeletedItems(message));
  return { removed, pruned: gone.length - kept.length, emptied: kept.length - removed.length };
};

export const messageChanges = (
  snapshot: ReadonlyArray<IndexedMessage>,
  index: ReadonlyArray<IndexedMessage>,
  prunedBefore?: number
): { readonly changes: ReadonlyArray<MailChange>; readonly pruned: number; readonly emptied: number } => {
  const before = earlierOf(snapshot, index);
  const { removed, pruned, emptied } = removedOf(snapshot, new Set(before.values()), prunedBefore);
  return {
    changes: [...index.flatMap((message) => nowChange(before.get(message), message)), ...removed.map((message) => mailChange(message, 'removed', 'owner'))],
    pruned,
    emptied,
  };
};
