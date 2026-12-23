import { canCompareZones, isWestAtSomeTime, isZoneName, zoneForStore, zoneNamedIn } from '../domain/zone-time.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';
import { storeSettingsPath } from './store-settings.ts';
import { isStoreSetUp } from './store-set-up.ts';
import { dropKeptLine, keepZoneLine } from './zone-news.ts';

// The sync tool files each item under a day of one zone, and keeps the zone in the settings of the store. With no flag it
// keeps the zone that it has, or takes the zone of the computer: a server has UTC. The same zone again changes nothing.
export type StoreZone = {
  readonly flags: ReadonlyArray<string>;
  // `zoneKept`: the zone of the profile is not passed, and why. `zoneChanged`: the store gets another zone, and what follows.
  // Each one is in the output one time: the next collect finds the new zone in the store, or the same reason in
  // `zone-kept.json`. The owner reads it in the plan, where it waits until a run told it (`zone-news.ts`).
  readonly said: { readonly zoneKept?: string; readonly zoneChanged?: string };
};

type Places = { readonly files: Files; readonly store: string; readonly home: string };

// The zone of the profile: `zone` is the name that the sync tool knows on this system, `named` the name in the profile. A
// reason for the owner has the second one: it is the same on each system that uses the folder.
type ProfileZone = { readonly zone: string; readonly named: string };

export const NO_ZONE: StoreZone = { flags: [], said: {} };

const keptPath = (home: string): string => `${home}/zone-kept.json`;

// A reason that cannot be written down comes again in the next output.
const heldBack = async ({ files, home }: Places, zoneKept: string): Promise<StoreZone> => {
  const path = keptPath(home);
  const text = `${JSON.stringify({ zoneKept })}\n`;
  const before = await files.readText(path);
  if (before.ok && before.value === text) return NO_ZONE;
  if (await keepZoneLine(files, home, 'zoneKept', { line: zoneKept })) await files.writeText(path, text);
  return { flags: [], said: { zoneKept } };
};

// A reason that the owner did not hear yet is no longer true. When it is true again later, it is a new one.
const withoutReason = async ({ files, home }: Places, given: StoreZone): Promise<StoreZone> => {
  if (await dropKeptLine(files, home)) await files.writeText(keptPath(home), '{}\n');
  return given;
};

// The guard for a zone more to the west: in ask-marcel-office-sync 0.3.0, the chat messages of the first hours of a day go in
// no note after such a change. The guard can go when the pinned version holds the repair (its pull request 114) AND the store
// says which zone its chats have: `timezone` in its settings, or `zone` in `Chats/.sync-state.json`. The check that the store
// names a zone stays for good: with none, a change to the east loses messages too. One update in the old zone names it.
const zoneOfStore = async (deps: Places, { zone, named }: ProfileZone, now: Date): Promise<StoreZone> => {
  const passed: StoreZone = { flags: ['--timezone', zone], said: {} };
  if (!(await isStoreSetUp(deps.files, deps.store))) return passed;
  const settings = await deps.files.readText(await storeSettingsPath(deps.files, deps.store));
  const { timezone: kept } = jsonFieldsOf(settings.ok ? settings.value : '');
  if (typeof kept !== 'string' || !isZoneName(kept)) return heldBack(deps, `the store does not say yet which zone it keeps, so ${named} of the profile waits for a later update`);
  if (isWestAtSomeTime(zone, kept, now))
    return heldBack(deps, `the store keeps the zone ${kept}, not ${named} of the profile: a move to the west can lose chat messages from the notes`);
  if (!isWestAtSomeTime(kept, zone, now)) return withoutReason(deps, passed);
  const line = `the zone of the store changes from ${kept} to ${zone}: in this run or a later one, some evening chat messages can stand in the notes of two days`;
  // Nothing says the old zone after the update, so with no line for the owner the zone waits for a later update.
  if (!(await keepZoneLine(deps.files, deps.home, 'zoneChanged', { line, zone })))
    return { flags: [], said: { zoneKept: `the store keeps the zone ${kept}, not ${named} of the profile: the file .marcel/zone-news.json cannot be written` } };
  return withoutReason(deps, { ...passed, said: { zoneChanged: `${line}. Count each one time, and not as news` } });
};

export const storeZone = async (deps: Places, now: Date): Promise<StoreZone> => {
  const profile = await deps.files.readText(`${deps.home}/memory/profile.md`);
  const named = profile.ok ? zoneNamedIn(profile.value) : undefined;
  if (named === undefined || !profile.ok) return withoutReason(deps, NO_ZONE);
  if (!canCompareZones()) return heldBack(deps, 'this program cannot compare time zones, so the store does not get the zone of the profile');
  const zone = zoneForStore(profile.value);
  return zone === undefined ? withoutReason(deps, NO_ZONE) : zoneOfStore(deps, { zone, named }, now);
};
