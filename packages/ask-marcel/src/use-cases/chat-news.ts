import type { Change } from '../domain/changes.ts';
import type { ToRead } from '../domain/chat-news.ts';
import { rowsIn, isChatNote, messagesToRead, UNKNOWN } from '../domain/chat-news.ts';
import type { RewriteDeps } from './group-rewrites.ts';
import { changeFilesAfter } from './group-rewrites.ts';

// `isExact`: the run has changed chat notes, and the change files name the new messages of each one.
export type ChatNews = { readonly changes: ReadonlyArray<Change>; readonly isExact: boolean };

// Each changed chat note with the messages that the run reads.
export const withChatMessages = async (deps: RewriteDeps, changes: ReadonlyArray<Change>, cursor: number): Promise<ChatNews> => {
  const paths = changes.flatMap((change) => (change.source === 'file' && isChatNote(change.path) ? change.path : []));
  if (paths.length === 0) return { changes, isExact: false };
  const changeFiles = await changeFilesAfter(deps, cursor);
  const rows = rowsIn(changeFiles ?? []);
  const toRead = async (path: string): Promise<readonly [string, ToRead]> => {
    const note = await deps.files.readText(`${deps.storeFolder}/${path}`);
    return [path, note.ok ? messagesToRead(note.value, path, rows) : UNKNOWN];
  };
  const read = new Map(await Promise.all(paths.map(async (path) => toRead(path))));
  const named = changes.map((change) => {
    const one = change.source === 'file' ? read.get(change.path) : undefined;
    return one === undefined || change.source !== 'file' ? change : { ...change, messages: one.messages };
  });
  return { changes: named, isExact: read.values().every((one) => one.isExact) };
};
