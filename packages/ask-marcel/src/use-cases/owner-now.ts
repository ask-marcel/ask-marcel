import type { ZoneSource } from '../domain/zone-time.ts';
import { localOf } from '../domain/zone-time.ts';
import { zoneOf } from './plan-inputs.ts';
import type { Files } from './ports/files.ts';
import { storeSettingsPath } from './store-settings.ts';

// The day and the hour of the owner now. An agent takes "today" from its computer, and a server is on UTC: for an owner in
// UTC+8 that is the day before until 08:00. The zone is the one of the plan, or the one that the agent gives (`paths --tz`).
export type OwnerNow = { readonly day: string; readonly weekday: string; readonly time: string; readonly zone: string; readonly zoneSource: ZoneSource | 'given' };

type Places = { readonly memory: string; readonly store: string };

export const ownerNow = async (files: Files, { memory, store }: Places, now: Date, computerZone: string, given?: string): Promise<OwnerNow> => {
  if (given !== undefined) return { ...localOf(now.toISOString(), given), zone: given, zoneSource: 'given' };
  const { zone, source } = await zoneOf(files, { profile: `${memory}/profile.md`, storeConfig: await storeSettingsPath(files, store) }, computerZone);
  return { ...localOf(now.toISOString(), zone), zone, zoneSource: source };
};
