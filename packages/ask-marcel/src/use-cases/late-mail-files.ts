import type { FileChange } from '../domain/changes.ts';
import { missedFilesIn, missedKey, namesOfCard, threadFolderOf } from '../domain/late-mail-file.ts';
import { isProblemFile } from '../domain/problem-file.ts';
import { lastUpdateOf } from './failed-sources.ts';
import type { Files } from './ports/files.ts';
import type { StoreFile } from './ports/store.ts';

type Deps = { readonly files: Files; readonly storeFolder: string };
// The end and the start of the last closed collect.
type LastRun = { readonly cursor: number; readonly lastStart: string };

// `_runs/<stamp>/problems.jsonl`: a stamp is a time, with a `-` for each `:`.
const isAfter = (path: string, start: string): boolean => path.slice('_runs/'.length) >= start.replaceAll(':', '-');

const keysIn = (problems: string): ReadonlyArray<string> => missedFilesIn(problems).map((one) => missedKey(one));

// The files that the last closed run, or an update after it, could not get, and that the last update does not miss any more. Nothing
// when the program cannot tell what the last update missed.
const cameSince = async ({ files, storeFolder }: Deps, all: ReadonlyArray<StoreFile>, lastStart: string): Promise<ReadonlySet<string>> => {
  const last = await lastUpdateOf(files, storeFolder);
  if (last === undefined) return new Set();
  const paths = all.map(({ path }) => path).filter((path) => isProblemFile(path) && isAfter(path, lastStart));
  const missed = await Array.fromAsync(paths, async (path) => {
    const text = await files.readText(`${storeFolder}/${path}`);
    return keysIn(text.ok ? text.value : '');
  });
  return new Set(missed.flat()).difference(new Set(keysIn(last.text)));
};

// The files of older mails that an update brought after the cursor. A card that was only written again is none of them.
export const lateMailFiles = async (deps: Deps, all: ReadonlyArray<StoreFile>, { cursor, lastStart }: LastRun): Promise<ReadonlyArray<FileChange>> => {
  const cards = all.flatMap(({ path, modifiedAt }) => {
    const folder = Date.parse(modifiedAt) > cursor ? threadFolderOf(path) : undefined;
    return folder === undefined ? [] : { path, modifiedAt, folder };
  });
  const came = cards.length === 0 ? new Set<string>() : await cameSince(deps, all, lastStart);
  if (came.size === 0) return [];
  const found = await Array.fromAsync(cards, async ({ path, modifiedAt, folder }): Promise<ReadonlyArray<FileChange>> => {
    const card = await deps.files.readText(`${deps.storeFolder}/${path}`);
    const isLate = namesOfCard(path, card.ok ? card.value : '').some((item) => came.has(missedKey({ folder, item })));
    return isLate ? [{ source: 'file', group: 'news', kind: 'changed', path, at: modifiedAt, cameLate: true }] : [];
  });
  return found.flat();
};
