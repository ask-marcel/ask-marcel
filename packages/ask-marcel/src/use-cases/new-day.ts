import { dueNow, withDueNow, withUnreadItems } from '../domain/due-now.ts';
import { timeOfStamp } from '../domain/run-stamp.ts';
import { localOf } from '../domain/zone-time.ts';
import { readItemBook } from './items.ts';
import { zoneOf } from './plan-inputs.ts';
import type { Files } from './ports/files.ts';
import { storeSettingsPath } from './store-settings.ts';

// `isTold`: the run makes a plan. `names`: the numbers of the items, for the summary, only when there are some.
export type NewDay = { readonly isTold: boolean; readonly names: { readonly dueItems?: ReadonlyArray<number> }; readonly inDigest: (digest: string) => string };
export const NO_NEW_DAY: NewDay = { isTold: false, names: {}, inDigest: (digest) => digest };

type Places = { readonly files: Files; readonly home: string; readonly storeFolder: string; readonly computerZone?: string };

// The owner's day of the newest run that made a plan: each plan leaves its move list in the folder of its run.
const isPlannedOn = async ({ files, home }: Places, dayOf: (utc: string) => string, today: string): Promise<boolean> => {
  const runs = await files.listEntries(`${home}/runs`);
  const names = (runs.ok ? runs.value : []).map(({ name }) => name).filter((name) => !Number.isNaN(Date.parse(timeOfStamp(name))) && dayOf(timeOfStamp(name)) === today);
  const plans = await Promise.all(names.map(async (name) => files.readText(`${home}/runs/${name}/moves.json`)));
  return plans.some((plan) => plan.ok);
};

// A run with no news keeps the plan. On a new day of the owner that plan is an old one, so what is due would not be told: then the run
// makes the plan of today, one time. Items that cannot be read make no "nothing new" either: they can hide what is due.
export const newDayOf = async (places: Places, now: Date): Promise<NewDay> => {
  const { files, home, storeFolder, computerZone = 'UTC' } = places;
  const { zone } = await zoneOf(files, { profile: `${home}/memory/profile.md`, storeConfig: await storeSettingsPath(files, storeFolder) }, computerZone);
  const dayOf = (utc: string): string => localOf(utc, zone).day;
  const today = dayOf(now.toISOString());
  if (await isPlannedOn(places, dayOf, today)) return NO_NEW_DAY;
  const book = await readItemBook(files, home);
  if (!book.ok) return { isTold: true, names: {}, inDigest: (digest) => withUnreadItems(digest, book.error.message) };
  const due = dueNow(book.value.items, today);
  return due.length === 0 ? NO_NEW_DAY : { isTold: true, names: { dueItems: due.map(({ id }) => id) }, inDigest: (digest) => withDueNow(digest, due, today) };
};
