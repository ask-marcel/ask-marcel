import { NEW_HOME } from '../domain/old-names.ts';
import type { AskedBefore } from '../use-cases/sign-in-asked.ts';
import { createAskedBefore } from '../use-cases/sign-in-asked.ts';
import type { BackgroundJob } from '../use-cases/background-job.ts';
import type { TickDeps } from '../use-cases/background-tick.ts';
import { createBackgroundTick } from '../use-cases/background-tick.ts';
import type { Collect } from '../use-cases/collect.ts';
import type { SignedInCollect, SignedInCollectDeps } from '../use-cases/keep-signed-in.ts';
import { createSignedInCollect } from '../use-cases/keep-signed-in.ts';
import type { Clock } from '../use-cases/ports/clock.ts';
import type { Files } from '../use-cases/ports/files.ts';
import { userFolderOf } from './updates.ts';

export type SignInPlace = Pick<SignedInCollectDeps, 'processes' | 'logger' | 'workspace' | 'isStoreBusy'> & {
  readonly files: Files;
  readonly clock: Clock;
  // Only the program of the package keeps the request of Microsoft, as the job: a developer's own sign-in is not for a test.
  readonly isPackage: boolean;
  readonly platform: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
};

const askedIn = ({ isPackage, platform, environment, files, processes, clock, workspace }: SignInPlace): { readonly asked?: AskedBefore } => {
  const userFolder = isPackage ? userFolderOf(platform, environment) : undefined;
  return userFolder === undefined ? {} : { asked: createAskedBefore({ files, processes, clock, workspace, userFolder }) };
};
const checkedCollect = (place: SignInPlace, collect: Collect, how: Pick<SignedInCollectDeps, 'mayOpenWindow' | 'isUnattended'>): SignedInCollect => {
  const { processes, logger, workspace, isStoreBusy } = place;
  return createSignedInCollect({ processes, logger, workspace, isStoreBusy, collect, ...how, ...askedIn(place) });
};

// The collect of a run, with the check of the sign-in before it. The morning plan has nobody there (`--unattended`).
export const collectOfRun = (place: SignInPlace, collect: Collect, isUnattended: boolean | undefined): SignedInCollect =>
  checkedCollect(place, collect, { isUnattended: isUnattended === true });

export type TickPlace = Omit<TickDeps, 'homes' | 'collect'> & {
  readonly place: SignInPlace;
  // Undefined: this computer cannot have a job.
  readonly job: Pick<BackgroundJob, 'folders'> | undefined;
  readonly collectOf: (isComplete: boolean) => Collect;
};

// One start of the background update: nobody is there, and the windows of all work folders of the job count together.
// No plugin: only the owner's own run starts the programs of a plugin.
export const tickFor = ({ place, job, collectOf, ...deps }: TickPlace): ReturnType<typeof createBackgroundTick> =>
  createBackgroundTick({
    ...deps,
    homes: async () => ((await job?.folders()) ?? []).map((folder) => `${folder}/${NEW_HOME}`),
    collect: async (isComplete, mayOpenWindow) => checkedCollect(place, collectOf(isComplete), { mayOpenWindow, isUnattended: true })([]),
  });
