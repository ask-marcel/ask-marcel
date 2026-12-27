import type { BackgroundLog, BackgroundRun, FailCause } from '../domain/background-log.ts';
import { backgroundLogText, failureForOwner, withRun } from '../domain/background-log.ts';
import type { Background, Moment } from '../domain/background.ts';
import { isCompleteDue, momentOf } from '../domain/background.ts';
import { plainReason } from '../domain/plain-reason.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import { isTime } from '../domain/run-state.ts';
import { whyNothingRead } from '../domain/small-fetch.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Alone } from './alone.ts';
import { backgroundAt, backgroundLogAt, logPath, zoneOfOwner } from './background.ts';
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

// One start of the background update. The computer starts it each half hour, and it decides by itself what there is to do.

export type TickDeps = {
  readonly files: Files;
  readonly clock: Clock;
  readonly logger: Logger;
  readonly home: string;
  readonly store: string;
  readonly computerZone: string;
  // The lock of the background update: one works at a time.
  readonly alone: Alone;
  // The collect with no plugin and no plan. A complete one asks for each source.
  readonly collect: (isComplete: boolean) => Promise<Result<SignedInSummary, StepError>>;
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
  'needs-owner': { cause: 'sign-in', reason: 'Microsoft wants you to sign in again. Say "sign in".' },
  'needs-browser': { cause: 'browser', reason: 'Ask Marcel finds no browser to sign in. Say "sign in".' },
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

const endOf = ({ at, seconds = 0 }: BackgroundRun): number => Date.parse(at) + (seconds + 1) * MS_IN_SECOND;

// Did another update work after the end of this one, for example the one of a plan? Then the owner signed in again. A later start
// of the background that read nothing is not such an update.
const isUpdatedSince = async ({ files, store }: TickDeps, { runs }: BackgroundLog, failure: BackgroundRun): Promise<boolean> => {
  const text = await files.readText(`${store}/.last-update.json`);
  const { last_run: lastRun } = jsonFieldsOf(text.ok ? text.value : '');
  if (!isTime(lastRun)) return false;
  const time = Date.parse(lastRun);
  return time > endOf(failure) && runs.every((run) => !(time >= Date.parse(run.at) && time <= endOf(run)));
};

// The hours count from the last try, also when that one ended in another way: it can have opened a window too.
const isHeldBack = async (deps: TickDeps, log: BackgroundLog, { background, zone, now }: Now): Promise<boolean> => {
  const last = log.runs.findLast(({ result }) => result !== 'busy');
  const failure = background === undefined ? undefined : failureForOwner(log, background, zone);
  if (last === undefined || failure === undefined) return false;
  const age = now.getTime() - Date.parse(last.at);
  return age >= 0 && age < HOLD_MS && !(await isUpdatedSince(deps, log, failure));
};

const update = async (deps: TickDeps, log: BackgroundLog, now: Date): Promise<TickSummary> => {
  const at = now.toISOString();
  // A log that cannot be written costs only the line in the plan.
  const keep = async (run: BackgroundRun): Promise<unknown> => deps.files.writeText(logPath(deps.home), backgroundLogText(withRun(log, run)));
  await keep({ at, result: 'started' });
  const last = await lastUpdateOf(deps.files, deps.store);
  const outcome = await outcomeOf(deps, await deps.collect(isCompleteDue(last?.at, now)));
  const seconds = Math.round((deps.clock.now().getTime() - now.getTime()) / MS_IN_SECOND);
  await keep({ at, ...outcome, seconds });
  deps.logger.info('background.done', { result: outcome.result, kind: outcome.kind, cause: outcome.cause, seconds });
  return outcome;
};

const momentNow = async (deps: TickDeps): Promise<Now & { readonly moment: Moment }> => {
  const [background, zone, now] = [await backgroundAt(deps), await zoneOfOwner(deps), deps.clock.now()];
  return { background, zone, now, moment: momentOf(background, now, zone) };
};

export const createBackgroundTick = (deps: TickDeps) => async (): Promise<Result<TickSummary, StepError>> => {
  // With nothing to do, not even a lock is made: this can be a folder where the owner never said yes.
  const first = await momentNow(deps);
  if (first.moment !== 'due') return ok({ result: first.moment });
  const done = await deps.alone(async () => {
    // The lock can take some seconds. A plan writes that it is open before it looks for this lock, so one of the two sees the other.
    const { moment, ...at } = await momentNow(deps);
    if (moment !== 'due') return ok<TickSummary>({ result: moment });
    if (await isPlanMade(deps)) return ok<TickSummary>({ result: 'plan-open' });
    const log = await backgroundLogAt(deps);
    if (await isHeldBack(deps, log, at)) return ok<TickSummary>({ result: 'needs-owner' });
    return ok(await update(deps, log, at.now));
  });
  return !done.ok && done.error.cause === 'busy' ? ok({ result: 'busy' }) : done;
};
