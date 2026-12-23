import type { StoreSync } from '../domain/store-sync.ts';
import { hasSource } from '../domain/store-sources.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';
import { storeSettingsPath } from './store-settings.ts';

// From 0.3.0, ask-marcel-office-sync keeps the choice of every To Do list in the settings of the store, and each update
// then takes the lists made since. A store of an older version does not hold the choice, so the collect gives it one
// time. Never two times: the owner can take the choice out of the settings, and it stays out.

export type TodoListsDeps = { readonly files: Files; readonly store: string; readonly home: string };

const ALL = ['--todo-lists', 'all'] as const;
const ONE = '--todo-list';

export const namesAllLists = (sources: ReadonlyArray<string>): boolean => sources.includes(ALL[0]);

const givenPath = (home: string): string => `${home}/todo-lists.json`;

// The set-up of the skill takes every list. A later sync for more sources replaces the record of it and does not name To
// Do: then the lists of the store came from the set-up. A sync that named single lists is the choice of the owner, and a
// store with no record was not made by the skill.
const meantAll = async (deps: TodoListsDeps, sync: StoreSync | undefined): Promise<boolean> => {
  if (sync === undefined || sync.sources.includes(ONE)) return false;
  if (namesAllLists(sync.sources)) return true;
  const lists = await deps.files.listEntries(`${deps.store}/To Do`);
  return lists.ok && hasSource(lists.value);
};

// The choice is in the settings of the store now, or was there. A mark that cannot be written is tried again by the next
// collect.
export const keepGiven = async (deps: Pick<TodoListsDeps, 'files' | 'home'>): Promise<void> => {
  await deps.files.writeText(givenPath(deps.home), `${JSON.stringify({ todoLists: 'all' })}\n`);
};

// The flags that this collect adds to the store update: the choice, or nothing.
export const todoListsFlags = async (deps: TodoListsDeps, sync: StoreSync | undefined): Promise<ReadonlyArray<string>> => {
  const given = await deps.files.readText(givenPath(deps.home));
  if (given.ok) return [];
  const settings = await deps.files.readText(await storeSettingsPath(deps.files, deps.store));
  if (!settings.ok) return [];
  if (jsonFieldsOf(settings.value).todoLists === undefined) return (await meantAll(deps, sync)) ? ALL : [];
  await keepGiven(deps);
  return [];
};
