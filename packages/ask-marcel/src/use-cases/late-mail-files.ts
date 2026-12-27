import type { FileChange } from '../domain/changes.ts';
import type { Card, MissedFile } from '../domain/late-mail-file.ts';
import { cardOf, lookAtMissed, missedFilesIn, missedFilesText, missedKey, parseMissedFiles, threadFolderOf } from '../domain/late-mail-file.ts';
import { isProblemFile } from '../domain/problem-file.ts';
import { lastUpdateOf } from './failed-sources.ts';
import type { Files } from './ports/files.ts';
import type { StoreFile } from './ports/store.ts';

type Deps = { readonly files: Files; readonly home: string; readonly storeFolder: string };

const textAt = async (files: Files, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};

// `_runs/<stamp>/problems.jsonl`
const stampIn = (path: string): string => path.slice('_runs/'.length, path.lastIndexOf('/'));

// What each update after `readTo` could not get, in the problem files that the store still has.
const missedAfter = async ({ files, storeFolder }: Deps, all: ReadonlyArray<StoreFile>, readTo: string): Promise<ReadonlyArray<MissedFile>> => {
  const paths = all.map(({ path }) => path).filter((path) => isProblemFile(path) && stampIn(path) > readTo);
  const missed = await Array.fromAsync(paths, async (path) => missedFilesIn(await textAt(files, `${storeFolder}/${path}`)));
  return missed.flat();
};

// The cards of the threads that miss a file.
const cardsOf = async ({ files, storeFolder }: Deps, all: ReadonlyArray<StoreFile>, missed: ReadonlyArray<MissedFile>): Promise<ReadonlyArray<Card>> => {
  const folders = new Set(missed.map(({ folder }) => folder));
  const cards = await Array.fromAsync(all, async ({ path, modifiedAt }) => {
    const folder = threadFolderOf(path);
    return folders.has(folder) ? [cardOf(path, folder, modifiedAt, await textAt(files, `${storeFolder}/${path}`))] : [];
  });
  return cards.flat();
};

// For `changes`: the files of older mails that an update brought after the cursor. A list that cannot be written costs only their news.
export const lateMailFiles = async (deps: Deps, all: ReadonlyArray<StoreFile>, cursor: number): Promise<ReadonlyArray<FileChange>> => {
  const path = `${deps.home}/missed-files.json`;
  const before = parseMissedFiles(await textAt(deps.files, path));
  const found = [...before.files, ...(await missedAfter(deps, all, before.readTo))];
  if (found.length === 0) return [];
  const missed = new Map(found.map((file) => [missedKey(file), file])).values().toArray();
  const last = await lastUpdateOf(deps.files, deps.storeFolder);
  const still = new Set(missedFilesIn(last?.text ?? '').map((file) => missedKey(file)));
  const { came, left } = lookAtMissed(missed, { cards: await cardsOf(deps, all, missed), still, cursor });
  // A thread that left the copy brings no file any more.
  const files = left.filter(({ folder }) => all.some((file) => file.path.startsWith(`${folder}/`)));
  const after = { readTo: last?.at.replaceAll(':', '-') ?? before.readTo, files };
  await deps.files.writeText(path, missedFilesText(after));
  return came.map((card) => ({ source: 'file', group: 'news', kind: 'changed', path: card.path, at: card.at, cameLate: true }));
};
