import type { ChangedNotes, CopiesLimit } from '../domain/changed-notes.ts';
import { changedNotesOf, changedNotesText, parseChangedNotes, recentNotes, withRun } from '../domain/changed-notes.ts';
import { keptSkipOf } from '../domain/store-prune.ts';
import type { Files } from './ports/files.ts';
import { readPruneSetting } from './read-prune-setting.ts';

type Places = { readonly files: Files; readonly home: string; readonly store: string };

const textAt = async (files: Files, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};
const pathOf = (home: string): string => `${home}/changed-notes.json`;

// After a run of the sync tool, and before the next one writes its file again. A list that cannot be written costs only the line.
export const keepChangedNotes = async ({ files, home, store }: Places, now: Date): Promise<void> => {
  const last = await textAt(files, `${store}/.last-update.json`);
  const found = recentNotes(changedNotesOf(last), now);
  if (found.length === 0) return;
  const before = await textAt(files, pathOf(home));
  const runs = recentNotes(parseChangedNotes(before), now);
  await files.writeText(pathOf(home), changedNotesText(withRun(runs, found)));
};

export const changedNotesFor = async (files: Files, home: string, now: Date): Promise<ReadonlyArray<ChangedNotes>> => {
  const text = await textAt(files, pathOf(home));
  return recentNotes(parseChangedNotes(text), now);
};

// `today`: the day of now in the zone of the copy. Undefined: no limit, one that cannot be read, or one that leaves the
// archive out (`storeConfig`: the settings file of the store).
export const copiesLimit = async (files: Files, home: string, storeConfig: string, today: string): Promise<CopiesLimit | undefined> => {
  const setting = await readPruneSetting(files, home);
  if (!setting.ok || keptSkipOf(await textAt(files, storeConfig)).includes('archive')) return undefined;
  return setting.value === undefined ? undefined : { days: setting.value.days, today };
};
