import type { Background, Hours, Moment } from '../domain/background.ts';
import { backgroundText, momentOf, parseBackground } from '../domain/background.ts';
import type { BackgroundLog, BackgroundRun, StoppedAt } from '../domain/background-log.ts';
import { NO_LOG, parseBackgroundLog, stoppedWords, withoutOwnerFailures } from '../domain/background-log.ts';
import type { SkippedStarts } from '../domain/background-skips.ts';
import { skippedOf } from '../domain/background-skips.ts';
import { parseStart, silentSince, silentWords } from '../domain/background-start.ts';
import type { PlanSignIn } from '../domain/plan-sign-in.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { localOf } from '../domain/zone-time.ts';
import { isAtWork } from './alone.ts';
import type { BackgroundJob } from './background-job.ts';
import { skipsAt } from './background-skips.ts';
import type { HolderDeps } from './lock-holder.ts';
import { zoneOf } from './plan-inputs.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';
import { storeSettingsPath } from './store-settings.ts';
import { currentLog } from './updated-since.ts';

// The background update as the owner sees it: on, paused, off, and how it goes. The update itself is in `background-tick.ts`.

export type BackgroundPlaces = { readonly files: Files; readonly home: string };
export type BackgroundDeps = BackgroundPlaces & HolderDeps & { readonly store: string; readonly computerZone: string };
// `job`: the job in the scheduler of the computer, for the work folder with this full path. Undefined: this computer cannot have one yet.
export type JobPlace = { readonly job: Pick<BackgroundJob, 'isThere' | 'join' | 'leave'> | undefined; readonly workspace: string };

// The lock of the update that works now: `.marcel/background.lock`.
export const BACKGROUND = 'background';
export const settingPath = (home: string): string => `${home}/background.json`;
export const startPath = (home: string): string => `${home}/background-start.json`;
export const logPath = (home: string): string => `${home}/background-log.json`;

export const backgroundAt = async ({ files, home }: BackgroundPlaces): Promise<Background | undefined> => {
  const text = await files.readText(settingPath(home));
  return text.ok ? parseBackground(text.value) : undefined;
};
export const backgroundLogAt = async ({ files, home }: BackgroundPlaces): Promise<BackgroundLog> => {
  const text = await files.readText(logPath(home));
  return text.ok ? parseBackgroundLog(text.value) : NO_LOG;
};

// The hours are of the zone that the plan shows.
export const zoneOfOwner = async ({ files, home, store, computerZone }: Omit<BackgroundDeps, keyof HolderDeps>): Promise<string> => {
  const paths = { profile: `${home}/memory/profile.md`, storeConfig: await storeSettingsPath(files, store) };
  const { zone } = await zoneOf(files, paths, computerZone);
  return zone;
};

export type BackgroundStatus = {
  // `never-asked`: the owner said neither yes nor no.
  readonly state: 'never-asked' | 'running' | 'waiting' | Exclude<Moment, 'due'>;
  readonly hours: Hours | null;
  readonly zone: string;
  readonly pausedUntil: string | null;
  // The start of the last update that worked, and the last one of all.
  readonly lastGood: string | null;
  readonly last: BackgroundRun | null;
  // The line for the owner when it stopped working.
  readonly stopped: string | null;
  // The job that starts it. `not-possible`: this computer cannot have one yet, so nothing starts the update by itself.
  readonly job: 'there' | 'missing' | 'not-needed' | 'not-possible';
  // When it switched itself off, because nobody used Ask Marcel for 14 days.
  readonly restedAt?: string;
  // The starts of the last day that did no update, and why. Only when there are some.
  readonly skipped?: ReadonlyArray<SkippedStarts>;
};

const stateOf = (background: Background | undefined, moment: Moment, isRunning: boolean): BackgroundStatus['state'] => {
  if (isRunning) return 'running';
  if (background === undefined) return 'never-asked';
  return moment === 'due' ? 'waiting' : moment;
};

// Why no update comes: the job does not start it, or it starts and fails.
const stoppedOf = async (places: BackgroundPlaces, background: Background | undefined, log: BackgroundLog, at: StoppedAt): Promise<string | null> => {
  const start = await places.files.readText(startPath(places.home));
  const since = silentSince(background, start.ok ? parseStart(start.value) : undefined, at);
  return since === undefined ? (stoppedWords(background, log, at) ?? null) : silentWords(since, at);
};

const jobOf = async ({ job, workspace }: JobPlace, background: Background | undefined): Promise<BackgroundStatus['job']> => {
  if (job === undefined) return 'not-possible';
  if (background?.isOn !== true) return 'not-needed';
  return (await job.isThere(workspace)) ? 'there' : 'missing';
};

const statusOf = async (deps: BackgroundDeps & JobPlace): Promise<BackgroundStatus> => {
  const [background, log, zone, now] = [await backgroundAt(deps), await backgroundLogAt(deps), await zoneOfOwner(deps), deps.clock.now()];
  const isRunning = await isAtWork({ ...deps, name: BACKGROUND });
  const moment = momentOf(background, now, zone);
  const skipped = skippedOf(await skipsAt(deps, now));
  return {
    state: stateOf(background, moment, isRunning),
    hours: background === undefined ? null : { days: background.days, from: background.from, to: background.to },
    zone,
    pausedUntil: moment === 'paused' ? (background?.pausedUntil ?? null) : null,
    lastGood: log.lastGood,
    last: log.runs.at(-1) ?? null,
    stopped: await stoppedOf(deps, background, await currentLog(deps, log, background, zone), { now, zone }),
    job: await jobOf(deps, background),
    ...(background?.restedAt !== undefined && { restedAt: background.restedAt }),
    ...(skipped.length > 0 && { skipped }),
  };
};

const refused = (message: string): Result<never, StepError> => err({ step: BACKGROUND, cause: 'refused', message });

export type BackgroundAct =
  { readonly kind: 'status' } | { readonly kind: 'off' } | { readonly kind: 'on'; readonly hours: Hours | null } | { readonly kind: 'pause'; readonly until: string };
type Change = Exclude<BackgroundAct, { readonly kind: 'status' }>;

const NO_HOURS: Hours = { days: [], from: '00:00', to: '00:00' };

// The setting after the words of the owner. A no is kept too, so that nobody asks him again. `on` starts the count of what failed anew.
const settingAfter = async (deps: BackgroundDeps, act: Change): Promise<Result<Background, StepError>> => {
  const [before, now] = [await backgroundAt(deps), deps.clock.now().toISOString()];
  const kept: Background = before ?? { ...NO_HOURS, isOn: false, since: now, pausedUntil: null };
  // A no takes the mark of the rest away too: the owner knows it then.
  const { hasJob, since, days, from, to } = kept;
  if (act.kind === 'off') return ok({ days, from, to, isOn: false, since, pausedUntil: null, ...(hasJob === true && { hasJob }) });
  if (act.kind === 'pause') {
    if (!kept.isOn) return refused('the background update is not on, so there is nothing to pause');
    const today = localOf(now, await zoneOfOwner(deps)).day;
    return act.until > today ? ok({ ...kept, pausedUntil: act.until }) : refused(`background pause --until needs a day after today (${today})`);
  }
  const hours = act.hours ?? (kept.days.length > 0 ? kept : undefined);
  if (hours === undefined) return refused('background on needs --days, --from and --to the first time');
  return ok({ days: hours.days, from: hours.from, to: hours.to, isOn: true, since: now, pausedUntil: null });
};

const keep = async ({ files, home }: BackgroundPlaces, setting: Background): Promise<Result<true, StepError>> => {
  const written = await files.writeText(settingPath(home), backgroundText(setting));
  return written.ok ? ok(true) : err({ step: BACKGROUND, cause: written.error.kind, message: written.error.message });
};

// A yes counts only with its job, so the job comes first.
const switchOn = async (deps: BackgroundDeps, job: NonNullable<JobPlace['job']>, workspace: string, setting: Background): Promise<Result<true, StepError>> => {
  if (deps.store !== `${deps.home}/store`) return refused('the background update needs the copy in its own place, .marcel/store of the work folder');
  const joined = await job.join(workspace);
  // A lock or a full disk is no word of the company: the skill keeps a refusal of the computer as a no, and nothing else.
  const why = !joined.ok && joined.error.cause === 'not-allowed' ? '. Your company can forbid such a job' : '';
  if (!joined.ok) return refused(`the background update is not on: ${joined.error.message}${why}`);
  const written = await keep(deps, { ...setting, hasJob: true });
  // A no in another folder can have come before this yes was on the disk, and taken the job away.
  if (written.ok) return (await job.isThere(workspace)) ? written : job.join(workspace);
  // Without its yes on the disk, the folder needs no job. An older yes stays.
  const before = await backgroundAt(deps);
  if (before?.isOn !== true) await job.leave(workspace);
  return written;
};

// A no counts at once: a job that stays finds nothing to do.
const changeTo = async (deps: BackgroundDeps & JobPlace, act: Change, setting: Background): Promise<Result<true, StepError>> => {
  const { job, workspace } = deps;
  if (job !== undefined && act.kind === 'on') return switchOn(deps, job, workspace, setting);
  const kept = await keep(deps, setting);
  if (job === undefined || !kept.ok || act.kind !== 'off') return kept;
  const left = await job.leave(workspace);
  return left.ok ? left : refused(`the background update is off, but its job is still in the scheduler of the computer and does nothing: ${left.error.message}`);
};

export type ManageBackground = (act: BackgroundAct) => Promise<Result<BackgroundStatus, StepError>>;

export const createBackground =
  (deps: BackgroundDeps & JobPlace): ManageBackground =>
  async (act) => {
    if (act.kind !== 'status') {
      const setting = await settingAfter(deps, act);
      if (!setting.ok) return setting;
      const changed = await changeTo(deps, act, setting.value);
      if (!changed.ok) return changed;
    }
    return ok(await statusOf(deps));
  };

// The line at the top of the plan when the background update stopped working. The collect of the plan looked at the sign-in too:
// when it knows how that is, the plan says so by itself, and a sign-in that works again is no news.
export const stoppedForPlan = async (
  places: BackgroundPlaces & { readonly store: string },
  at: { readonly now: Date; readonly zone: string },
  signIn: PlanSignIn | null
): Promise<string | null> => {
  const [background, log] = [await backgroundAt(places), await backgroundLogAt(places)];
  const isKnown = signIn !== null && signIn.status !== 'not-checked';
  return stoppedOf(places, background, isKnown ? withoutOwnerFailures(log) : await currentLog(places, log, background, at.zone), at);
};
