import type { BackgroundLog, BackgroundRun } from '../domain/background-log.ts';
import { backgroundLogText, failuresIn, withRun } from '../domain/background-log.ts';
import type { Background, Moment } from '../domain/background.ts';
import { isCompleteDue, momentOf } from '../domain/background.ts';
import { plainReason } from '../domain/plain-reason.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import { isTime } from '../domain/run-state.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Alone } from './alone.ts';
import { backgroundAt, backgroundLogAt, logPath, zoneOfOwner } from './background.ts';
import { lastUpdateOf } from './failed-sources.ts';
import type { SignedInSummary } from './keep-signed-in.ts';
import { isPlanMade } from './open-plan.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';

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
  readonly reason?: string;
};

// Each try can open a window of the sign-in, so not one each half hour.
const HOLD_MS = 14_400_000;
const MS_IN_SECOND = 1000;
const FOR_THE_OWNER = {
  'needs-owner': { cause: 'sign-in', reason: 'Microsoft wants you to sign in again. Say "sign in".' },
  'needs-browser': { cause: 'browser', reason: 'Ask Marcel finds no browser to sign in. Say "sign in".' },
} as const;

type Outcome = Omit<BackgroundRun, 'at' | 'seconds'>;

// The words of the sync tool can hold the name of a source, so the log has only our own ones.
const failureOf = ({ signIn, sources }: SignedInSummary): Outcome => {
  if (signIn.status === 'needs-owner' || signIn.status === 'needs-browser') return { result: 'failed', ...FOR_THE_OWNER[signIn.status] };
  const [store] = sources;
  const raw = store === undefined || store.status === 'done' ? '' : store.reason;
  return { result: 'failed', cause: 'other', reason: plainReason(raw.replace(/^exit code \d+: /, '')) };
};

const outcomeOf = (collected: Result<SignedInSummary, StepError>): Outcome => {
  if (!collected.ok) return { result: 'failed', cause: 'other', reason: plainReason(collected.error.message) };
  if (collected.value.storeBusy) return { result: 'busy' };
  return collected.value.ok ? { result: 'done', kind: collected.value.restAsOf === undefined ? 'complete' : 'small' } : failureOf(collected.value);
};

// Did another update work after the end of this one, for example the one of a plan? Then the owner signed in again.
const isUpdatedSince = async ({ files, store }: TickDeps, { at, seconds = 0 }: BackgroundRun): Promise<boolean> => {
  const text = await files.readText(`${store}/.last-update.json`);
  const { last_run: lastRun } = jsonFieldsOf(text.ok ? text.value : '');
  return isTime(lastRun) && Date.parse(lastRun) > Date.parse(at) + (seconds + 1) * MS_IN_SECOND;
};

const isHeldBack = async (deps: TickDeps, log: BackgroundLog, since: string, now: Date): Promise<boolean> => {
  const last = failuresIn(log, since).at(-1);
  if (last === undefined || (last.cause !== 'sign-in' && last.cause !== 'browser')) return false;
  const age = now.getTime() - Date.parse(last.at);
  return age >= 0 && age < HOLD_MS && !(await isUpdatedSince(deps, last));
};

const update = async (deps: TickDeps, log: BackgroundLog, now: Date): Promise<TickSummary> => {
  const at = now.toISOString();
  // A log that cannot be written costs only the line in the plan.
  const keep = async (run: BackgroundRun): Promise<unknown> => deps.files.writeText(logPath(deps.home), backgroundLogText(withRun(log, run)));
  await keep({ at, result: 'started' });
  const last = await lastUpdateOf(deps.files, deps.store);
  const outcome = outcomeOf(await deps.collect(isCompleteDue(last?.at, now)));
  const seconds = Math.round((deps.clock.now().getTime() - now.getTime()) / MS_IN_SECOND);
  await keep({ at, ...outcome, seconds });
  deps.logger.info('background.done', { result: outcome.result, kind: outcome.kind, cause: outcome.cause, seconds });
  const { result, kind, reason } = outcome;
  return { result: result === 'started' ? 'failed' : result, ...(kind !== undefined && { kind }), ...(reason !== undefined && { reason }) };
};

const momentNow = async (deps: TickDeps): Promise<{ readonly background: Background | undefined; readonly moment: Moment; readonly now: Date }> => {
  const [background, now] = [await backgroundAt(deps), deps.clock.now()];
  return { background, now, moment: momentOf(background, now, await zoneOfOwner(deps)) };
};

export const createBackgroundTick = (deps: TickDeps) => async (): Promise<Result<TickSummary, StepError>> => {
  // With nothing to do, not even a lock is made: this can be a folder where the owner never said yes.
  const first = await momentNow(deps);
  if (first.moment !== 'due') return ok({ result: first.moment });
  const done = await deps.alone(async () => {
    // The lock can take some seconds. A plan writes that it is open before it looks for this lock, so one of the two sees the other.
    const { background, moment, now } = await momentNow(deps);
    if (background === undefined || moment !== 'due') return ok<TickSummary>({ result: moment === 'due' ? 'off' : moment });
    if (await isPlanMade(deps)) return ok<TickSummary>({ result: 'plan-open' });
    const log = await backgroundLogAt(deps);
    if (await isHeldBack(deps, log, background.since, now)) return ok<TickSummary>({ result: 'needs-owner' });
    return ok(await update(deps, log, now));
  });
  return !done.ok && done.error.cause === 'busy' ? ok({ result: 'busy' }) : done;
};
