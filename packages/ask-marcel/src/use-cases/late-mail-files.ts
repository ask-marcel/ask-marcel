import type { FileChange } from '../domain/changes.ts';
import type { Card, MissedFile, MissedFiles } from '../domain/late-mail-file.ts';
import { cardOf, lookAtMissed, missedFilesIn, missedFilesText, missedKey, notToldYet, parseMissedFiles, threadFolderOf } from '../domain/late-mail-file.ts';
import { isProblemFile } from '../domain/problem-file.ts';
import { lastUpdateOf } from './failed-sources.ts';
import type { Files } from './ports/files.ts';
import type { StoreFile } from './ports/store.ts';

type Deps = { readonly files: Files; readonly home: string; readonly storeFolder: string };

// The text of a file, or nothing when it cannot be read, as when another program holds it.
const textAt = async (files: Files, path: string): Promise<string | undefined> => {
  const text = await files.readText(path);
  return text.ok ? text.value : undefined;
};

// The list, or nothing when it is there and cannot be read: a run must not write over it then. No file yet is an empty list.
const listAt = async (files: Files, path: string): Promise<MissedFiles | undefined> => {
  const text = await files.readText(path);
  if (!text.ok && text.error.kind !== 'not-found') return undefined;
  return parseMissedFiles(text.ok ? text.value : '');
};

// `_runs/<stamp>/problems.jsonl`
const stampIn = (path: string): string => path.slice('_runs/'.length, path.lastIndexOf('/'));

type MissedLately = { readonly files: ReadonlyArray<MissedFile>; readonly isAll: boolean };

// What each update after `readTo` could not get, in the problem files that the store still has. `isAll`: each of them could be read.
const missedAfter = async ({ files, storeFolder }: Deps, all: ReadonlyArray<StoreFile>, readTo: string): Promise<MissedLately> => {
  const paths = all.map(({ path }) => path).filter((path) => isProblemFile(path) && stampIn(path) > readTo);
  const texts = await Array.fromAsync(paths, async (path) => textAt(files, `${storeFolder}/${path}`));
  return { files: texts.flatMap((text) => (text === undefined ? [] : missedFilesIn(text))), isAll: !texts.includes(undefined) };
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

// For `changes`: the files of older mails that an update brought after the cursor. A list that cannot be read or written costs only
// their news of this run. After a problem file that cannot be read, the next run reads the same ones again.
export const lateMailFiles = async (deps: Deps, all: ReadonlyArray<StoreFile>, cursor: number): Promise<ReadonlyArray<FileChange>> => {
  const path = `${deps.home}/missed-files.json`;
  const before = await listAt(deps.files, path);
  if (before === undefined) return [];
  const lately = await missedAfter(deps, all, before.readTo);
  const found = [...lately.files, ...notToldYet(before.files, cursor)];
  if (before.files.length + found.length === 0) return [];
  const missed = new Map(found.map((file) => [missedKey(file), file])).values().toArray();
  const last = await lastUpdateOf(deps.files, deps.storeFolder);
  const still = new Set(missedFilesIn(last?.text ?? '').map((file) => missedKey(file)));
  const { came, left } = lookAtMissed(missed, { cards: await cardsOf(deps, all, missed), still, cursor });
  // A thread that left the copy brings no file any more.
  const files = left.filter(({ folder }) => all.some((file) => file.path.startsWith(`${folder}/`)));
  const readTo = last !== undefined && lately.isAll ? last.at.replaceAll(':', '-') : before.readTo;
  await deps.files.writeText(path, missedFilesText({ readTo, files }));
  return came.map((card) => ({ source: 'file', group: 'news', kind: 'changed', path: card.path, at: card.at, cameLate: true }));
};
