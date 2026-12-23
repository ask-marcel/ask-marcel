import { canCompareZones, isWestAtSomeTime, isZoneName, zoneForStore, zoneNamedIn } from '../domain/zone-time.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';
import { storeSettingsPath } from './store-settings.ts';
import { isStoreSetUp } from './store-set-up.ts';

// The sync tool files each item under a day of one zone, and keeps the zone in the settings of the store. With no flag it
// keeps the zone that it has, or takes the zone of the computer: a server has UTC. The same zone again changes nothing.
export type StoreZone = {
  readonly flags: ReadonlyArray<string>;
  // `zoneKept`: the zone of the profile is not passed, and why. `zoneChanged`: the store gets another zone, and what follows.
  // Each one comes one time: the next collect finds the new zone in the store, or the same reason in `zone-kept.json`.
  readonly said: { readonly zoneKept?: string; readonly zoneChanged?: string };
};

type Places = { readonly files: Files; readonly store: string; readonly home: string };

// The zone of the profile: `zone` is the name that the sync tool knows on this system, `named` the name in the profile. A
// reason for the owner has the second one: it is the same on each system that uses the folder.
type ProfileZone = { readonly zone: string; readonly named: string };

export const NO_ZONE: StoreZone = { flags: [], said: {} };

// A reason that cannot be written down comes again in the next output.
const heldBack = async ({ files, home }: Places, zoneKept: string): Promise<StoreZone> => {
  const path = `${home}/zone-kept.json`;
  const text = `${JSON.stringify({ zoneKept })}\n`;
  const before = await files.readText(path);
  if (before.ok && before.value === text) return NO_ZONE;
  await files.writeText(path, text);
  return { flags: [], said: { zoneKept } };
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
  if (!isWestAtSomeTime(kept, zone, now)) return passed;
  const zoneChanged = `the zone of the store changes from ${kept} to ${zone}: in this run or a later one, some evening chat messages can stand in the notes of two days. Count each one time, and not as news`;
  return { ...passed, said: { zoneChanged } };
};

export const storeZone = async (deps: Places, now: Date): Promise<StoreZone> => {
  const profile = await deps.files.readText(`${deps.home}/memory/profile.md`);
  const named = profile.ok ? zoneNamedIn(profile.value) : undefined;
  if (named === undefined || !profile.ok) return NO_ZONE;
  if (!canCompareZones()) return heldBack(deps, 'this program cannot compare time zones, so the store does not get the zone of the profile');
  const zone = zoneForStore(profile.value);
  return zone === undefined ? NO_ZONE : zoneOfStore(deps, { zone, named }, now);
};
