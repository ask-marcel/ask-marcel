import type { Change } from '../domain/changes.ts';
import type { PluginChange } from '../domain/changes.ts';
import { messageChanges } from '../domain/changes.ts';
import type { PluginOutput } from '../domain/plugin-outputs.ts';
import { pluginChanges } from '../domain/plugin-outputs.ts';
import { readToOf } from '../domain/read-border.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { RunState } from '../domain/run-state.ts';
import { fileChanges } from '../domain/store-files.ts';
import type { ChangedItem, OwnWrite } from '../domain/write-log.ts';
import { changedItemOf, makerOf, NO_ITEM, parseWriteLog } from '../domain/write-log.ts';
import { noMailOf } from './first-copy.ts';
import { lateMailFiles } from './late-mail-files.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';
import type { MessageIndex, Store } from './ports/store.ts';

// `pruned`: the mails that left the index because ask-marcel-office-sync pruned them, and `emptied`: the mails that left Deleted Items.
// Both are counted and left out of the changes.
export type Found = { readonly since: string; readonly changes: ReadonlyArray<Change>; readonly ownWrites: number; readonly pruned: number; readonly emptied: number };
export const NO_MESSAGES: MessageIndex = { messages: [], badLines: 0 };
export type StoreAccess = { readonly files: Files; readonly store: Store; readonly home: string; readonly storeFolder: string };

// An output folder that is not there, or that cannot be listed, has no news.
const outputChanges = async (access: StoreAccess, outputs: ReadonlyArray<PluginOutput>, cursor: number): Promise<ReadonlyArray<PluginChange>> => {
  const listed = await Promise.all(outputs.map(async (output) => ({ output, files: await access.store.listFiles(output.folder) })));
  return listed.flatMap(({ output, files }) => (files.ok ? pluginChanges(output, files.value, cursor) : []));
};

export const readIndex = async (access: StoreAccess, path: string, step: string, what: string): Promise<Result<MessageIndex, StepError>> => {
  const index = await access.store.readMessageIndex(path);
  return index.ok ? index : err({ step, cause: index.error.kind, message: `${what} (${index.error.message})` });
};

// The messages of the store. A store whose mail did not come yet, or that has none (`noMailOf`), has no list of them: it holds no
// message. Any other store with no list stops the run.
export const readMessages = async (access: StoreAccess): Promise<Result<MessageIndex, StepError>> => {
  const index = await readIndex(access, `${access.storeFolder}/Mailbox/_meta/messages.jsonl`, 'readMessageIndex', 'no message index in the store');
  if (index.ok || index.error.cause !== 'not-found') return index;
  return (await noMailOf({ files: access.files, store: access.storeFolder, home: access.home })) === undefined ? index : ok(NO_MESSAGES);
};

// The write log of the skill. No log yet: no write to leave out.
const readWrites = async (access: StoreAccess): Promise<ReadonlyArray<OwnWrite>> => {
  const text = await access.files.readText(`${access.home}/writes.jsonl`);
  return parseWriteLog(text.ok ? text.value : '');
};

// The item of a change: the Graph id of each copy of a mail, or the front matter of a store note. A note that cannot be
// read has no id. An output file of a plugin has none.
const itemOf = async (access: StoreAccess, index: MessageIndex, change: Change): Promise<ChangedItem> => {
  if (change.source === 'mail') return { ids: index.messages.flatMap((message) => (message.key === change.key ? (message.messageId ?? []) : [])) };
  if (change.source === 'plugin') return NO_ITEM;
  const note = await access.files.readText(`${access.storeFolder}/${change.path}`);
  return note.ok ? changedItemOf(note.value) : NO_ITEM;
};

// The changes that the skill did not make itself, with a mark on each one that it can have made. With no id in the log, no note is read.
const withoutOwn = async (access: StoreAccess, index: MessageIndex, all: ReadonlyArray<Change>, state: RunState): Promise<ReadonlyArray<Change>> => {
  const [cursor, readTo] = [Date.parse(state.cursor), readToOf(state)];
  const writes = await readWrites(access);
  const hasIds = writes.some((write) => write.at > readTo && typeof write.id === 'string');
  const judged = await Promise.all(all.map(async (change) => ({ change, maker: makerOf(change, hasIds ? await itemOf(access, index, change) : NO_ITEM, writes, cursor, readTo) })));
  return judged.flatMap(({ change, maker }) => {
    if (maker === 'own') return [];
    return maker === 'maybe' && change.source === 'file' ? { ...change, maybeOwn: true as const } : change;
  });
};

// Every change after the cursor, with no cap: after a holiday the digest is longer, and nothing is left out.
// The changes that the skill made itself are left out and counted.
export const findChanges = async (
  access: StoreAccess,
  state: RunState,
  index: MessageIndex,
  outputs: ReadonlyArray<PluginOutput>,
  prunedBefore: number | undefined
): Promise<Result<Found, StepError>> => {
  const snapshot = await readIndex(access, `${access.home}/${state.snapshot}`, 'readSnapshot', 'no snapshot of the last run');
  if (!snapshot.ok) return snapshot;
  const files = await access.store.listFiles(access.storeFolder);
  if (!files.ok) return err({ step: 'listStoreFiles', cause: files.error.kind, message: files.error.message });
  const cursor = Date.parse(state.cursor);
  // A store that has no mail any more says nothing about the mails of the last run: the owner did not delete them.
  const mail = messageChanges(index === NO_MESSAGES ? [] : snapshot.value.messages, index.messages, prunedBefore);
  const all = [...mail.changes, ...fileChanges(files.value, cursor), ...(await outputChanges(access, outputs, cursor))];
  const changes = await withoutOwn(access, index, all, state);
  const late = await lateMailFiles(access, files.value, cursor);
  return ok({ since: state.cursor, changes: [...changes, ...late], ownWrites: all.length - changes.length, pruned: mail.pruned, emptied: mail.emptied });
};
