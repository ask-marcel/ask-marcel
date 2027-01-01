import type { BackgroundLog, BackgroundRun, FailCause } from '../domain/background-log.ts';
import { backgroundLogText, failureForOwner, isWindowHeld, withOtherLogs, withRun } from '../domain/background-log.ts';
import type { Background, Moment } from '../domain/background.ts';
import { isCompleteDue, momentOf } from '../domain/background.ts';
import { startText } from '../domain/background-start.ts';
import { keepSkipped } from './background-skips.ts';
import { plainReason } from '../domain/plain-reason.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import { whyNothingRead } from '../domain/small-fetch.ts';
import type { Alone } from './alone.ts';
import { backgroundAt, backgroundLogAt, logPath, startPath, zoneOfOwner } from './background.ts';
import { NO_STORE } from './collect.ts';
import { lastUpdateOf } from './failed-sources.ts';
import type { SignedInSummary } from './keep-signed-in.ts';
import { isPlanMade } from './open-plan.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';
import { problemsAfter } from './small-fetch.ts';
import { syncedSources } from './synced-sources.ts';
import { currentLog } from './updated-since.ts';

// One start of the background update. The computer starts it each half hour, and it decides by itself what there is to do.

export type TickDeps = {
  readonly files: Files;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly home: string;
  readonly store: string;
  readonly computerZone: string;
  // The `.marcel` folder of each work folder that the job of this user serves, this one with them.
  readonly homes?: () => Promise<ReadonlyArray<string>>;
  // The lock of the background update: one works at a time.
  readonly alone: Alone;
  // The collect with no plugin and no plan. A complete one asks for each source.
  // `mayOpenWindow`: false after windows of the sign-in that brought nothing.
  readonly collect: (isComplete: boolean, mayOpenWindow: boolean) => Promise<Result<SignedInSummary, StepError>>;
};

export type TickSummary = {
  // `plan-open`: a plan is being made. `needs-owner`: the sign-in needs him, and it is too early to try again.
  readonly result: Exclude<Moment, 'due'> | 'plan-open' | 'needs-owner' | 'done' | 'failed' | 'busy';
  readonly kind?: 'small' | 'complete';
  // Only after a failure.
  readonly cause?: FailCause;
  readonly reason?: string;
};

// Each try can open a window of the sign-in, so not one each half hour.
const HOLD_MS = 14_400_000;
const MS_IN_SECOND = 1000;
const FOR_THE_OWNER = {
  'needs-owner': { cause: 'sign-in', reason: 'Microsoft wants you to sign in again. Say "Ask Marcel, sign in".' },
  'needs-browser': { cause: 'browser', reason: 'Ask Marcel finds no browser to sign in. Say "Ask Marcel, sign in".' },
} as const;

const NO_COPY = 'there is no copy yet. Say "first Ask Marcel run".';

type Outcome = Omit<BackgroundRun, 'at' | 'seconds' | 'result'> & { readonly result: Exclude<BackgroundRun['result'], 'started'> };

// The words of the sync tool can hold the name of a source, so the log has only our own ones.
const failureOf = ({ signIn }: SignedInSummary, raw: string): Outcome => {
  if (signIn.status === 'needs-owner' || signIn.status === 'needs-browser') return { result: 'failed', ...FOR_THE_OWNER[signIn.status] };
  return { result: 'failed', cause: 'other', reason: raw === NO_STORE ? NO_COPY : plainReason(raw.replace(/^exit code \d+: /, '')) };
};
// The row of the store is the first one.
const reasonIn = ({ sources }: SignedInSummary): string => sources.flatMap((source) => (source.status === 'done' ? [] : source.reason))[0] ?? '';

// An update that ended well can still have read nothing: with no network, each source fails for itself.
const outcomeOf = async ({ files, store }: TickDeps, collected: Result<SignedInSummary, StepError>): Promise<Outcome> => {
  if (!collected.ok) return { result: 'failed', cause: 'other', reason: plainReason(collected.error.message) };
  const { ok: isDone, storeBusy, restAsOf, startedAt } = collected.value;
  if (storeBusy) return { result: 'busy' };
  if (!isDone) return failureOf(collected.value, reasonIn(collected.value));
  const kind = restAsOf === undefined ? 'complete' : 'small';
  const problems = await problemsAfter({ files, store }, new Date(startedAt), 0);
  const why = whyNothingRead(problems ?? '', await syncedSources(files, store), kind === 'small');
  return why === undefined ? { result: 'done', kind } : failureOf(collected.value, why);
};

type Now = { readonly background: Background | undefined; readonly zone: string; readonly now: Date };

// The hours count from the last try, also when that one ended in another way: it can have opened a window too.
const isHeldBack = async (deps: TickDeps, log: BackgroundLog, { background, zone, now }: Now): Promise<boolean> => {
  const open = await currentLog(deps, log, background, zone);
  const last = log.runs.findLast(({ result }) => result !== 'busy');
  if (last === undefined || background === undefined || failureForOwner(open, background, zone) === undefined) return false;
  const age = now.getTime() - Date.parse(last.at);
  return age >= 0 && age < HOLD_MS;
};

// May a window of the sign-in open now? The windows of the other work folders count too.
const mayOpen = async (deps: TickDeps, log: BackgroundLog, since: string, now: Date): Promise<boolean> => {
  const homes = (await deps.homes?.()) ?? [];
  const others = await Promise.all(homes.map(async (home) => backgroundLogAt({ files: deps.files, home })));
  return !isWindowHeld(withOtherLogs(log, others), since, now);
};

const update = async (deps: TickDeps, log: BackgroundLog, now: Date, since: string): Promise<TickSummary> => {
  const at = now.toISOString();
  // A log that cannot be written costs only the line in the plan.
  const keep = async (run: BackgroundRun): Promise<unknown> => deps.files.writeText(logPath(deps.home), backgroundLogText(withRun(log, run)));
  await keep({ at, result: 'started' });
  const last = await lastUpdateOf(deps.files, deps.store);
  // With no network, a complete one reads nothing: then the rest of the copy does not wait two hours for the next one.
  const hasReadNothing = last !== undefined && whyNothingRead(last.text, await syncedSources(deps.files, deps.store), false) !== undefined;
  const collected = await deps.collect(hasReadNothing || isCompleteDue(last?.at, now), await mayOpen(deps, log, since, now));
  const outcome = await outcomeOf(deps, collected);
  const isSignedIn = outcome.result === 'failed' && collected.ok && collected.value.signIn.status === 'ok';
  const hadWindow = collected.ok && collected.value.signIn.status === 'not-checked' && collected.value.signIn.hadWindow === true;
  const seconds = Math.round((deps.clock.now().getTime() - now.getTime()) / MS_IN_SECOND);
  await keep({ at, ...outcome, seconds, ...(isSignedIn && { isSignedIn }), ...(hadWindow && { hadWindow }) });
  deps.logger.info('background.done', { result: outcome.result, kind: outcome.kind, cause: outcome.cause, seconds });
  return outcome;
};

const momentNow = async (deps: TickDeps): Promise<Now & { readonly moment: Moment }> => {
  const [background, zone, now] = [await backgroundAt(deps), await zoneOfOwner(deps), deps.clock.now()];
  return { background, zone, now, moment: momentOf(background, now, zone) };
};

export const createBackgroundTick = (deps: TickDeps) => async (): Promise<Result<TickSummary, StepError>> => {
  // With nothing to do, no lock is made. Without a yes of the owner, nothing is written at all.
  const first = await momentNow(deps);
  if (first.background?.isOn === true) await deps.files.writeText(startPath(deps.home), startText(first.now.toISOString()));
  if (first.moment !== 'due') return ok({ result: first.moment });
  const done = await deps.alone(async () => {
    // The lock can take some seconds. A plan writes that it is open before it looks for this lock, so one of the two sees the other.
    const { moment, ...at } = await momentNow(deps);
    if (moment !== 'due') return ok<TickSummary>({ result: moment });
    if (await isPlanMade(deps)) return ok<TickSummary>({ result: 'plan-open' });
    const log = await backgroundLogAt(deps);
    if (await isHeldBack(deps, log, at)) return ok<TickSummary>({ result: 'needs-owner' });
    return ok(await update(deps, log, at.now, at.background?.since ?? ''));
  });
  const ended = !done.ok && done.error.cause === 'busy' ? ok<TickSummary>({ result: 'busy' }) : done;
  if (ended.ok) await keepSkipped(deps, ended.value.result, first.now);
  return ended;
};
