import type { Change } from '../domain/changes.ts';
import { canMissRows } from '../domain/chat-news.ts';
import { rowsOfNote } from '../domain/late-source.ts';
import type { NoteRow } from '../domain/late-source.ts';
import { isFileNote, meetingOf, settledAt } from '../domain/older-files.ts';
import type { RewriteDeps } from './group-rewrites.ts';
import { changeFilesAfter } from './group-rewrites.ts';
import { rowsByPath } from './late-sources.ts';

// `cursor` and `lastStart`: the end and the start of the last closed collect.
export type LastRun = { readonly cursor: number; readonly lastStart: number; readonly now: Date };

// The rows after the cursor, or nothing when one of them can be missing: then no file gets the mark.
const rowsOf = async (deps: RewriteDeps, { cursor, now }: LastRun): Promise<ReadonlyMap<string, ReadonlyArray<NoteRow>> | undefined> => {
  const runs = await deps.store.listFiles(`${deps.storeFolder}/_runs`);
  const paths = runs.ok ? runs.value.map(({ path }) => path) : [];
  if (canMissRows(paths, cursor, now)) return undefined;
  const texts = await changeFilesAfter(deps, cursor);
  if (texts === undefined || texts.some((text) => !text.endsWith('\n'))) return undefined;
  return rowsByPath(texts);
};

const textOf = async ({ files, storeFolder }: RewriteDeps, path: string): Promise<string> => {
  const text = await files.readText(`${storeFolder}/${path}`);
  return text.ok ? text.value : '';
};

// The changes, with a mark on each old file that the update only copied again or for the first time. These stand last. None is left out.
export const withOlderFilesLast = async (deps: RewriteDeps, all: ReadonlyArray<Change>, last: LastRun): Promise<ReadonlyArray<Change>> => {
  if (all.every((change) => !(change.source === 'file' && isFileNote(change.path)))) return all;
  const rows = await rowsOf(deps, last);
  if (rows === undefined) return all;
  const isOlder = async (change: Change): Promise<boolean> => {
    if (change.source !== 'file' || change.maybeOlder === true || change.cameLate === true || !isFileNote(change.path) || rowsOfNote(rows, change.path).length > 0) return false;
    const meeting = meetingOf(change.path);
    return settledAt(change.path, await textOf(deps, change.path), meeting === undefined ? '' : await textOf(deps, meeting)) < last.lastStart;
  };
  // One after the other: the first update of a new version can write thousands of them.
  const marked = await Array.fromAsync(all, async (change): Promise<Change> => ((await isOlder(change)) && change.source === 'file' ? { ...change, copiedAgain: true } : change));
  const isMarked = (change: Change): boolean => change.source === 'file' && change.copiedAgain === true;
  return [...marked.filter((change) => !isMarked(change)), ...marked.filter((change) => isMarked(change))];
};
