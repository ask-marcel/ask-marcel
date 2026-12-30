import { NEW_HOME } from '../domain/old-names.ts';
import { restedNotice } from '../domain/unused.ts';
import { localOf } from '../domain/zone-time.ts';
import { backgroundAt } from '../use-cases/background.ts';
import type { BackgroundJob } from '../use-cases/background-job.ts';
import type { PathsDeps } from '../use-cases/paths.ts';
import { createPaths } from '../use-cases/paths.ts';
import type { Files } from '../use-cases/ports/files.ts';

export type PathsPlace = Omit<PathsDeps, 'correctJob' | 'noteUse' | 'rested'> & {
  readonly files: Files;
  readonly workspace: string;
  readonly zone: string;
  // Undefined: this computer cannot have a job.
  readonly job: Pick<BackgroundJob, 'correct'> | undefined;
};

// The first command of each run and each question, with what it does for the background update.
// The place that notes a use (`noteUse`) is not chosen yet: until then, no update switches itself off. With it, the job must note the
// present time itself when it finds no time, or one in the future: else the update of a person who never comes back goes on for ever.
export const pathsFor = ({ files, workspace, zone, job, ...deps }: PathsPlace): ReturnType<typeof createPaths> =>
  createPaths({
    ...deps,
    ...(job !== undefined && { correctJob: job.correct }),
    rested: async () => {
      const background = await backgroundAt({ files, home: `${workspace}/${NEW_HOME}` });
      const at = background?.restedAt;
      return at === undefined ? undefined : restedNotice(localOf(at, zone).day);
    },
  });
