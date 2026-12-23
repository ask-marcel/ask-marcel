import { isWestAtSomeTime, isZoneName, zoneForStore } from '../domain/zone-time.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';
import { storeSettingsPath } from './store-settings.ts';
import { isStoreSetUp } from './store-set-up.ts';

// The sync tool files each item under a day of one zone, and keeps the zone in the settings of the store. With no flag it
// keeps the zone that it has, or takes the zone of the computer: a server has UTC. The same zone again changes nothing.
export type StoreZone = {
  readonly flags: ReadonlyArray<string>;
  // `zoneKept`: the zone of the profile is not passed, and why. `zoneChanged`: the store gets another zone, and what follows.
  // The next collect finds the new zone in the store, so it does not say this again.
  readonly said: { readonly zoneKept?: string; readonly zoneChanged?: string };
};

const AS_IT_IS: StoreZone = { flags: [], said: {} };
const heldBack = (zoneKept: string): StoreZone => ({ flags: [], said: { zoneKept } });

// The guard for a zone more to the west: in ask-marcel-office-sync 0.3.0, the chat messages of the first hours of a day go in
// no note after such a change. The guard can go when the pinned version holds the repair (its pull request 114) AND the store
// says which zone its chats have: `timezone` in its settings, or `zone` in `Chats/.sync-state.json`. The check that the store
// names a zone stays for good: with none, a change to the east loses messages too. One update in the old zone names it.
export const storeZone = async (deps: { readonly files: Files; readonly store: string; readonly home: string }, now: Date): Promise<StoreZone> => {
  const profile = await deps.files.readText(`${deps.home}/memory/profile.md`);
  const zone = profile.ok ? zoneForStore(profile.value) : undefined;
  if (zone === undefined) return AS_IT_IS;
  const passed: StoreZone = { flags: ['--timezone', zone], said: {} };
  if (!(await isStoreSetUp(deps.files, deps.store))) return passed;
  const settings = await deps.files.readText(await storeSettingsPath(deps.files, deps.store));
  const { timezone: kept } = jsonFieldsOf(settings.ok ? settings.value : '');
  if (typeof kept !== 'string' || !isZoneName(kept)) return heldBack(`the store does not say yet which zone it keeps, so ${zone} of the profile waits for a later update`);
  if (isWestAtSomeTime(zone, kept, now)) return heldBack(`the store keeps the zone ${kept}, not ${zone} of the profile: a move to the west can lose chat messages from the notes`);
  if (!isWestAtSomeTime(kept, zone, now)) return passed;
  const zoneChanged = `the zone of the store changes from ${kept} to ${zone}: in this run or a later one, some evening chat messages can stand in the notes of two days. Count each one time, and not as news`;
  return { ...passed, said: { zoneChanged } };
};
