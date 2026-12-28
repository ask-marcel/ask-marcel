import { NEW_HOME } from '../domain/old-names.ts';
import { zoneNamedIn } from '../domain/zone-time.ts';
import type { Files } from '../use-cases/ports/files.ts';

// The office tools take `today` from the zone in ASKMARCEL_TZ, else from the computer. A server is on UTC, and the owner is
// not. So a tool of the package that starts in the work folder gets the zone of the profile there. A zone that somebody gave
// (ASKMARCEL_TZ, or `--tz` in the call) wins. Undefined: this folder names no zone.
export const TOOL_ZONE = 'ASKMARCEL_TZ';

export const toolZoneIn = async (files: Pick<Files, 'readText'>, folder: string, given: string | undefined): Promise<string | undefined> => {
  if (given !== undefined && given !== '') return given;
  const profile = await files.readText(`${folder}/${NEW_HOME}/memory/profile.md`);
  return profile.ok ? zoneNamedIn(profile.value) : undefined;
};
