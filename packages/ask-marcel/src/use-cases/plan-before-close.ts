import { parseCollectRecord } from '../domain/collect-record.ts';
import type { Result } from '../domain/result.ts';
import { err } from '../domain/result.ts';
import { runStamp } from '../domain/run-stamp.ts';
import type { Done } from './done.ts';
import { isOtherRun, needsPlan } from './open-runs.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';
import { readRunState } from './read-run-state.ts';

// A run that read news and made no plan must not close: the cursor would move, and nobody would hear of that news.
// Only the owner can want such a close, and then its reason is in the next plan.

const NO_PLAN =
  'this run read changes and made no plan, so the owner would never hear of them: run `plan`, then `done`. When your run has a plan, close it with the `collect.json` in its own folder. Only when the owner says that he wants no plan: --no-plan "<his reason>". Put the news into `items` before that: no later run gives them again';

// The collect can then be the one of the other run, so the word of the owner does not count.
const OTHER_RUN =
  'this run read changes and made no plan, and another run is open, so this collect can be the one of that run. When your run has a plan, close it with the `collect.json` in its own folder. When it has none, run `plan` with this collect, then `done`. While that run is open, --no-plan does not close';

const refuse = (cause: string, message: string): Result<never, StepError> => err({ step: 'done', cause, message });
const REFUSED = refuse('no-plan', NO_PLAN);
const REFUSED_BESIDE = refuse('not-told', OTHER_RUN);

type Deps = { readonly files: Files; readonly home: string };

// All that `done` refuses or keeps for another reason goes to `done`: a store that was not updated or is busy, a collect that is
// closed already (phase 2 brings only its receipt).
const lacksPlan = async ({ files, home }: Deps, collectFile: string): Promise<'no' | 'yes' | 'beside another run'> => {
  const text = await files.readText(collectFile);
  const parsed = parseCollectRecord(text.ok ? text.value : '');
  const state = await readRunState(files, home);
  if (!parsed.ok || !state.ok) return 'no';
  const { ok: isUpdated, storeBusy, startedAt, endedAt } = parsed.value;
  if (!isUpdated || storeBusy || (state.value !== undefined && Date.parse(state.value.cursor) === Date.parse(endedAt))) return 'no';
  const stamp = runStamp(new Date(startedAt));
  if (!(await needsPlan(files, home, stamp))) return 'no';
  return (await isOtherRun(files, home, state.value, stamp, 'open')) ? 'beside another run' : 'yes';
};

// The reason counts only for a run that needs a plan and has none: else the next plan would tell of a close that never was.
export const createPlannedDone =
  (deps: Deps, done: Done): Done =>
  async (collectFile, close) => {
    const lacks = await lacksPlan(deps, collectFile);
    if (lacks === 'beside another run') return REFUSED_BESIDE;
    if (lacks === 'yes') return close?.noPlan === undefined ? REFUSED : done(collectFile, close);
    return done(collectFile, close === undefined ? undefined : { pluginsFile: close.pluginsFile, noReceipt: close.noReceipt });
  };
