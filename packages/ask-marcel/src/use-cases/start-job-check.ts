import { parseStart, silentSince } from '../domain/background-start.ts';
import type { BackgroundJob } from './background-job.ts';
import { backgroundAt, startPath, zoneOfOwner } from './background.ts';
import type { BackgroundPlaces } from './background.ts';
import type { Collect } from './collect.ts';
import type { Clock } from './ports/clock.ts';

export type JobCheckDeps = BackgroundPlaces & {
  readonly clock: Clock;
  readonly store: string;
  readonly computerZone: string;
  readonly job: Pick<BackgroundJob, 'startNow'> | undefined;
};

// After a day with no start, the plan would say that the update does not start. But a computer that was off makes the same sign. So the
// collect of the plan starts the job once: when it works, it leaves its time and steps aside, because a plan is open.
export const createJobCheckedCollect =
  (deps: JobCheckDeps, collect: Collect): Collect =>
  async (plugins) => {
    const { files, home, clock, job } = deps;
    const [background, start] = [await backgroundAt(deps), await files.readText(startPath(home))];
    const at = { now: clock.now(), zone: await zoneOfOwner(deps) };
    if (job !== undefined && silentSince(background, start.ok ? parseStart(start.value) : undefined, at) !== undefined) await job.startNow();
    return collect(plugins);
  };
