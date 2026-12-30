import type { Background } from '../domain/background.ts';
import { backgroundText } from '../domain/background.ts';
import { isUnused, lastUseText, parseLastUse } from '../domain/unused.ts';
import { backgroundAt, settingPath } from './background.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { Scheduler } from './ports/scheduler.ts';

export type RestDeps = { readonly files: Files; readonly clock: Clock; readonly logger: Logger; readonly scheduler: Pick<Scheduler, 'remove'>; readonly userFolder: string };
type Found = { readonly home: string; readonly setting: Background };

export const lastUsePath = (userFolder: string): string => `${userFolder}/last-use.json`;

const settingsIn = async (files: Files, folders: ReadonlyArray<string>): Promise<ReadonlyArray<Found>> => {
  const found = await Promise.all(folders.map(async (folder) => ({ home: `${folder}/.marcel`, setting: await backgroundAt({ files, home: `${folder}/.marcel` }) })));
  return found.flatMap(({ home, setting }) => (setting === undefined ? [] : { home, setting }));
};

// After 14 days with no use, the update switches itself off in each work folder, and the job goes away. The settings come first: on a Mac,
// the job can end with its own removal. When the computer refuses the removal, the next start tries it again.
// A folder on a drive that is not connected now is forgotten, and that is meant: its status then says that nothing starts the update,
// and `background on` brings it back with its hours.
// True: the job is away.
export const restIfUnused = async ({ files, clock, logger, scheduler, userFolder }: RestDeps, folders: ReadonlyArray<string>): Promise<boolean> => {
  const [found, used, now] = [await settingsIn(files, folders), await files.readText(lastUsePath(userFolder)), clock.now()];
  const on = found.filter(({ setting }) => setting.isOn);
  const lastUse = used.ok ? parseLastUse(used.value) : undefined;
  // No time of a use (the first start after an update of Ask Marcel), or one in the future (a clock that was wrong): the 14 days begin now.
  if (on.length > 0 && (lastUse === undefined || Date.parse(lastUse) > now.getTime())) {
    await files.writeText(lastUsePath(userFolder), lastUseText(now.toISOString()));
    return false;
  }
  const settings = on.map(({ setting }) => setting);
  const mustRest = on.length > 0 ? isUnused(lastUse, settings, now) : found.some(({ setting }) => setting.restedAt !== undefined);
  if (!mustRest) return false;
  for (const { home, setting } of on) {
    const written = await files.writeText(settingPath(home), backgroundText({ ...setting, isOn: false, pausedUntil: null, restedAt: now.toISOString() }));
    if (!written.ok) return false;
  }
  logger.info('background.rested', { folders: on.length });
  const removed = await scheduler.remove();
  return removed.ok;
};
