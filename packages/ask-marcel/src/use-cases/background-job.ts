import { parseBackground } from '../domain/background.ts';
import type { JobState } from '../domain/job-state.ts';
import { startText } from '../domain/background-start.ts';
import { hasFolder, isJobOld, jobStateText, NO_JOB, parseJobState, withFolder, withoutFolder } from '../domain/job-state.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { lastUseText } from '../domain/unused.ts';
import type { Alone } from './alone.ts';
import { isAtWork } from './alone.ts';
import { startPath } from './background.ts';
import { lastUsePath, restIfUnused } from './background-rest.ts';
import type { HolderDeps } from './lock-holder.ts';
import type { Files } from './ports/files.ts';
import type { FolderMove } from './ports/folder-move.ts';
import type { Logger } from './ports/logger.ts';
import type { Scheduler, SchedulerError } from './ports/scheduler.ts';
import type { StepError } from './ports/step-error.ts';

// The one job of this user in the scheduler of the computer. It starts the background update of each work folder, one after the other.

export type JobDeps = HolderDeps & {
  readonly files: Files;
  readonly folders: Pick<FolderMove, 'wait'>;
  readonly logger: Logger;
  readonly scheduler: Scheduler;
  // The folder of this user, with the state of the job.
  readonly userFolder: string;
  // Two starts can change the state at the same moment.
  readonly alone: Alone;
  // The lock of the job while it runs, `background-job-run.lock` in the folder of this user.
  readonly aloneRunning: Alone;
  // The command that starts Ask Marcel, and the folder in which the updates start.
  readonly self: ReadonlyArray<string>;
  readonly root: string;
};

export const JOB = 'background-job';
export const JOB_RUN = 'background-job-run';
// The longest start: 13 minutes for the sign-in, 10 for a small update, 34 for a complete one, and 15 for the size limit of the copy.
// That is 72 of these 75 minutes.
const TICK_LIMIT_MS = 4_500_000;
const [STEP_MS, HOLD_LIMIT_MS] = [2000, 90_000];

export type JobRun = { readonly folders: number };
export type JobHold = { readonly result: 'held' | 'busy' | 'no-job' };
export type BackgroundJob = {
  // Is the job there, and does it serve this work folder?
  readonly isThere: (folder: string) => Promise<boolean>;
  // The yes and the no of the owner for one work folder. The last no takes the job away.
  readonly join: (folder: string) => Promise<Result<true, StepError>>;
  readonly leave: (folder: string) => Promise<Result<true, StepError>>;
  // After an update of Ask Marcel: the job starts the new program.
  readonly correct: () => Promise<void>;
  // Before an update: the job goes away until the next start of Ask Marcel, and the update that runs comes to its end. Windows does not
  // replace a program that runs.
  readonly hold: () => Promise<Result<JobHold, StepError>>;
  // What the job does at each start.
  readonly run: () => Promise<Result<JobRun, StepError>>;
  readonly startNow: () => Promise<void>;
  // Somebody uses Ask Marcel now.
  readonly noteUse: () => Promise<void>;
  // The work folders that it serves.
  readonly folders: () => Promise<ReadonlyArray<string>>;
};

const refusedBy = (error: SchedulerError): Result<never, StepError> => err({ step: JOB, cause: error.kind, message: error.message });

export const createBackgroundJob = (deps: JobDeps): BackgroundJob => {
  const { files, scheduler, userFolder, self, logger } = deps;
  const path = `${userFolder}/${JOB}.json`;
  const command = [...self, JOB];
  const stateNow = async (): Promise<JobState> => {
    const text = await files.readText(path);
    return text.ok ? parseJobState(text.value) : NO_JOB;
  };
  const keep = async (state: JobState): Promise<Result<true, StepError>> => {
    const written = await files.writeText(path, jobStateText(state));
    return written.ok ? ok(true) : err({ step: JOB, cause: written.error.kind, message: written.error.message });
  };
  // The state comes first and says that the job is not made yet. So a stop at any point leaves something that the next start repairs.
  const made = async (state: JobState): Promise<Result<true, StepError>> => {
    const before = await stateNow();
    const kept = await keep({ ...state, command, isHeld: true });
    if (!kept.ok) return kept;
    const job = await scheduler.make(command);
    const done = job.ok ? await keep({ ...state, command, isHeld: false }) : refusedBy(job.error);
    if (done.ok) return done;
    await keep(before);
    // The scheduler can have taken the job and answered too late.
    if (before.folders.length === 0) await scheduler.remove();
    return done;
  };
  const isBusy = async (): Promise<boolean> => isAtWork({ ...deps, home: userFolder, name: JOB_RUN });
  const isOn = async (folder: string): Promise<boolean> => {
    const text = await files.readText(`${folder}/.marcel/background.json`);
    return text.ok && parseBackground(text.value)?.isOn === true;
  };
  const foldersOn = async (state: JobState): Promise<ReadonlyArray<string>> => {
    const answers = await Promise.all(state.folders.map(async (folder) => ({ folder, isOn: await isOn(folder) })));
    return answers.filter((answer) => answer.isOn).map(({ folder }) => folder);
  };
  const restNow = async (): Promise<Result<boolean, StepError>> => {
    const { folders } = await stateNow();
    const isGone = await restIfUnused(deps, folders);
    if (isGone) await keep(NO_JOB);
    return ok(isGone);
  };
  const updateEach = async (): Promise<number> => {
    let count = 0;
    const folders = await foldersOn(await stateNow());
    // Each folder gets its time now: the update of the first one can be long, and the last one must not say that no update started.
    for (const folder of folders) await files.writeText(startPath(`${folder}/.marcel`), startText(deps.clock.now().toISOString()));
    for (const folder of folders) {
      const { isHeld } = await stateNow();
      if (isHeld) break;
      if (!(await isOn(folder))) continue;
      const ran = await deps.processes.run([...self, 'background', '--tick', '--workspace', folder], { cwd: deps.root, timeoutMs: TICK_LIMIT_MS });
      if (!ran.ok) logger.warn('background.notStarted', { kind: ran.error.kind });
      count += 1;
    }
    return count;
  };
  return {
    isThere: async (folder) => hasFolder(await stateNow(), folder) && scheduler.isThere(),
    startNow: scheduler.startNow,
    noteUse: async () => {
      await files.writeText(lastUsePath(userFolder), lastUseText(deps.clock.now().toISOString()));
    },
    folders: async () => {
      const { folders } = await stateNow();
      return folders;
    },
    join: async (folder) => deps.alone(async () => made(withFolder(await stateNow(), folder))),
    leave: async (folder) => {
      const { folders } = await stateNow();
      if (folders.length === 0) return ok(true);
      return deps.alone(async () => {
        const state = withoutFolder(await stateNow(), folder);
        // A folder that was moved or deleted has no yes any more, and must not hold the job.
        const others = await foldersOn(state);
        if (others.length > 0) return keep(state);
        const removed = await scheduler.remove();
        return removed.ok ? keep(NO_JOB) : refusedBy(removed.error);
      });
    },
    correct: async () => {
      if (!isJobOld(await stateNow(), command)) return;
      const corrected = await deps.alone(async () => {
        // Another start can have changed it in the meantime.
        const state = await stateNow();
        const folders = await foldersOn(state);
        // With no yes, no job: a first yes can have stopped before it was kept. The list stays, for a drive that is not connected now.
        return folders.length > 0 && isJobOld(state, command) ? made(state) : ok(true);
      });
      if (!corrected.ok) logger.warn('background.jobOld', { cause: corrected.error.cause });
    },
    hold: async () => {
      const { folders } = await stateNow();
      if (folders.length === 0) return ok({ result: 'no-job' });
      // The state first: with it, the next start of Ask Marcel makes the job again, whatever happens here.
      const held = await deps.alone(async () => {
        const kept = await keep({ ...(await stateNow()), isHeld: true });
        if (!kept.ok) return kept;
        const removed = await scheduler.remove();
        return removed.ok ? kept : refusedBy(removed.error);
      });
      if (!held.ok) return held;
      for (let waited = 0; waited < HOLD_LIMIT_MS; waited += STEP_MS) {
        // The wait first: a job that began just now has no lock yet.
        await deps.folders.wait(STEP_MS);
        if (!(await isBusy())) return ok({ result: 'held' });
      }
      return ok({ result: 'busy' });
    },
    run: async () =>
      deps.aloneRunning(async () => {
        // After a rest, no folder has a yes, so the update finds nothing to do.
        await deps.alone(restNow);
        return ok({ folders: await updateEach() });
      }),
  };
};
