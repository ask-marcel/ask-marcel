import { NEW_HOME } from '../domain/old-names.ts';
import { zoneOf } from '../use-cases/plan-inputs.ts';
import type { Files } from '../use-cases/ports/files.ts';
import { storeSettingsPath } from '../use-cases/store-settings.ts';

// The office tools take `today` from the zone in ASKMARCEL_TZ, else from the computer. A server is on UTC, and the owner is
// not. So a tool of the package that starts in the work folder gets the zone of the plan: the one of the profile there, else
// the one of the store. A zone that somebody gave (ASKMARCEL_TZ, or `--tz` in the call) wins. Undefined: this folder names none.
export const TOOL_ZONE = 'ASKMARCEL_TZ';

export const toolZoneIn = async (files: Files, folder: string, given: string | undefined): Promise<string | undefined> => {
  if (given !== undefined && given !== '') return given;
  const home = `${folder}/${NEW_HOME}`;
  const { zone, source } = await zoneOf(files, { profile: `${home}/memory/profile.md`, storeConfig: await storeSettingsPath(files, `${home}/store`) }, '');
  return source === 'computer' ? undefined : zone;
};
