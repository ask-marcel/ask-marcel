import { parseCollectRecord } from '../domain/collect-record.ts';
import type { Result } from '../domain/result.ts';
import { err } from '../domain/result.ts';
import { runStamp } from '../domain/run-stamp.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Done } from './done.ts';
import { isOtherRun, summaryPath, toldOf } from './open-runs.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';
import { readRunState } from './read-run-state.ts';

// A run that read news and made no plan must not close: the cursor would move, and nobody would hear of that news.
// Only the owner can want such a close, and then its reason is in the next plan.

const NO_PLAN =
  'this run read changes and made no plan, so the owner would never hear of them: run `plan`, then `done`. Only when the owner says that he wants no plan: --no-plan "<his reason>"';

type Deps = { readonly files: Files; readonly home: string };

// `needsPlan` comes from `changes` of 1.2.0 on: a run that began with an older version closes as it did there.
const needsPlan = async (files: Files, home: string, stamp: string): Promise<boolean> => {
  const summary = await files.readText(summaryPath(home, stamp));
  return summary.ok && jsonFieldsOf(summary.value)['needsPlan'] === true && (await toldOf(files, home, stamp)) === 'no plan';
};

// All that `done` refuses or keeps for another reason goes to `done`: a store that was not updated or is busy, a collect that is
// closed already (phase 2 brings only its receipt), and one that can be the collect of another run.
const lacksPlan = async ({ files, home }: Deps, collectFile: string): Promise<boolean> => {
  const text = await files.readText(collectFile);
  const parsed = parseCollectRecord(text.ok ? text.value : '');
  const state = await readRunState(files, home);
  if (!parsed.ok || !state.ok) return false;
  const { ok: isUpdated, storeBusy, startedAt, endedAt } = parsed.value;
  if (!isUpdated || storeBusy || (state.value !== undefined && Date.parse(state.value.cursor) === Date.parse(endedAt))) return false;
  const stamp = runStamp(new Date(startedAt));
  return (await needsPlan(files, home, stamp)) && !(await isOtherRun(files, home, state.value, stamp));
};

export const createPlannedDone =
  (deps: Deps, done: Done): Done =>
  async (collectFile, close): ReturnType<Done> => {
    const refused: Result<never, StepError> = err({ step: 'done', cause: 'no-plan', message: NO_PLAN });
    return close?.noPlan === undefined && (await lacksPlan(deps, collectFile)) ? refused : done(collectFile, close);
  };
