import type { ChangedNotes, CopiesLimit } from '../domain/changed-notes.ts';
import { changedNotesOf, changedNotesText, parseChangedNotes, recentNotes, withRun } from '../domain/changed-notes.ts';
import { keptNotesOf } from '../domain/kept-notes.ts';
import { keptSkipOf } from '../domain/store-prune.ts';
import type { Files } from './ports/files.ts';
import { readPruneSetting } from './read-prune-setting.ts';

type Places = { readonly files: Files; readonly home: string; readonly store: string };

const textAt = async (files: Files, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};
const changedPath = (home: string): string => `${home}/changed-notes.json`;
const keptPath = (home: string): string => `${home}/kept-notes.json`;

const listAt = async (files: Files, path: string, now: Date): Promise<ReadonlyArray<ChangedNotes>> => {
  const text = await textAt(files, path);
  return recentNotes(parseChangedNotes(text), now);
};
const addTo = async (files: Files, path: string, all: ReadonlyArray<ChangedNotes>, now: Date): Promise<void> => {
  const found = recentNotes(all, now);
  if (found.length === 0) return;
  const runs = await listAt(files, path, now);
  await files.writeText(path, changedNotesText(withRun(runs, found)));
};

// After a run or a prune of the sync tool, and before the next one writes its file again: the notes that the run copied, and the old
// ones that the prune did not delete. A list that cannot be written costs only the line.
export const keepChangedNotes = async ({ files, home, store }: Places, now: Date): Promise<void> => {
  const last = await textAt(files, `${store}/.last-update.json`);
  await addTo(files, changedPath(home), changedNotesOf(last), now);
  await addTo(files, keptPath(home), keptNotesOf(last), now);
};

export const changedNotesFor = async (files: Files, home: string, now: Date): Promise<ReadonlyArray<ChangedNotes>> => listAt(files, changedPath(home), now);
export const keptNotesFor = async (files: Files, home: string, now: Date): Promise<ReadonlyArray<ChangedNotes>> => listAt(files, keptPath(home), now);

// `today`: the day of now in the zone of the copy. Undefined: no limit, one that cannot be read, or one that leaves the
// archive out (`storeConfig`: the settings file of the store).
export const copiesLimit = async (files: Files, home: string, storeConfig: string, today: string): Promise<CopiesLimit | undefined> => {
  const setting = await readPruneSetting(files, home);
  if (!setting.ok || keptSkipOf(await textAt(files, storeConfig)).includes('archive')) return undefined;
  return setting.value === undefined ? undefined : { days: setting.value.days, today };
};
