import type { SyncWindow } from '../domain/store-sync.ts';
import { firstDayOf } from '../domain/store-sync.ts';
import { isTime } from '../domain/run-state.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';
import { isStoreSetUp } from './store-set-up.ts';
import { storeSettingsPath } from './store-settings.ts';

// A set-up for older days than the store has. The sync tool keeps a new first day before it copies something, and each later
// update goes on with it. A set-up that did not get so far (another sync held the store, the program did not start, a crash) is
// lost: a collect asks for its sources again, but never for its days. So it waits in a file of the workspace, and `check` gives it
// until the skill got the answer of the owner and deleted the file.
type Places = { readonly files: Files; readonly store: string; readonly home: string };

export type SetUpAgain = SyncWindow & { readonly startedAt: string; readonly sources: ReadonlyArray<string> };

const setUpAgainPath = (home: string): string => `${home}/set-up-again.json`;

const windowIn = (text: string): SyncWindow | undefined => {
  const { since, sinceDays } = jsonFieldsOf(text);
  if (typeof sinceDays === 'number') return { sinceDays };
  return typeof since === 'string' ? { since } : undefined;
};

// Does the window start before the first day that the store keeps for each update? No, when the store keeps none or the program
// cannot tell. `at`: when the set-up started, because a count of days moves.
export const asksOlderDays = async ({ files, store }: Omit<Places, 'home'>, window: SyncWindow, at: Date): Promise<boolean> => {
  const text = await files.readText(await storeSettingsPath(files, store));
  const kept = text.ok ? windowIn(text.value) : undefined;
  if (kept === undefined) return false;
  const [first, asked] = [firstDayOf(kept, at), firstDayOf(window, at)];
  return first !== null && (asked === null || asked < first);
};

// The set-up that must start again, or undefined when the store has its days now.
export const setUpAgainAt = async (places: Places): Promise<SetUpAgain | undefined> => {
  const text = await places.files.readText(setUpAgainPath(places.home));
  if (!text.ok) return undefined;
  const { startedAt, sources } = jsonFieldsOf(text.value);
  const window = windowIn(text.value);
  if (window === undefined || !isTime(startedAt) || !Array.isArray(sources)) return undefined;
  const names = sources.filter((source) => typeof source === 'string');
  return (await asksOlderDays(places, window, new Date(startedAt))) ? { ...window, startedAt, sources: names } : undefined;
};

type Asked = { readonly window: SyncWindow; readonly startedAt: string; readonly sources: ReadonlyArray<string> };

// At the start of each set-up, also of one that is refused at once because a sync runs. One for the days that the store has takes
// no offer away that the owner did not answer yet. A store that no run can update gets its whole set-up again anyway.
export const keepSetUp = async (places: Places, { window, startedAt, sources }: Asked): Promise<void> => {
  const path = setUpAgainPath(places.home);
  if ((await isStoreSetUp(places.files, places.store)) && (await asksOlderDays(places, window, new Date(startedAt)))) {
    await places.files.writeText(path, `${JSON.stringify({ ...window, startedAt, sources }, undefined, 2)}\n`);
    return;
  }
  const old = await places.files.exists(path);
  if (old.ok && old.value && (await setUpAgainAt(places)) === undefined) await places.files.remove(path);
};
