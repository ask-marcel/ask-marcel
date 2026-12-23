import type { Change } from '../domain/changes.ts';
import type { ChatRows } from '../domain/chat-news.ts';
import { canMissRows, chatRowsIn, isChatNote, messagesToRead, UNKNOWN } from '../domain/chat-news.ts';
import type { RewriteDeps } from './group-rewrites.ts';
import { changeFilesAfter } from './group-rewrites.ts';

// `isExact`: the run has changed chat notes, and the change files name the messages to read of each one.
export type ChatNews = { readonly changes: ReadonlyArray<Change>; readonly isExact: boolean };

// The rows after the cursor, or nothing when one can be missing.
const rowsAfter = async (deps: RewriteDeps, cursor: number, now: Date): Promise<ChatRows | undefined> => {
  const listed = await deps.store.listFiles(`${deps.storeFolder}/_runs`);
  const paths = listed.ok ? listed.value.map((file) => file.path) : [];
  if (canMissRows(paths, cursor, now)) return undefined;
  // With a file that cannot be read there is no row, so each note is read whole.
  return chatRowsIn((await changeFilesAfter(deps, cursor)) ?? []);
};

// Each changed chat note with the messages that the run reads. The notes are read one after the other: there can be
// thousands of them.
export const withChatMessages = async (deps: RewriteDeps, changes: ReadonlyArray<Change>, cursor: number, now: Date): Promise<ChatNews> => {
  const paths = changes.flatMap((change) => (change.source === 'file' && isChatNote(change.path) ? change.path : []));
  if (paths.length === 0) return { changes, isExact: false };
  const rows = await rowsAfter(deps, cursor, now);
  const read = await Array.fromAsync(paths, async (path) => {
    const note = await deps.files.readText(`${deps.storeFolder}/${path}`);
    return [path, rows !== undefined && note.ok ? messagesToRead(note.value, path, rows) : UNKNOWN] as const;
  });
  const byPath = new Map(read);
  const named = changes.map((change) => {
    const toRead = change.source === 'file' ? byPath.get(change.path) : undefined;
    return toRead === undefined ? change : { ...change, messages: toRead.messages };
  });
  return { changes: named, isExact: read.every(([, toRead]) => toRead.isExact) };
};
