import { isPlanOpen, openPlanText, parseOpenPlan } from '../domain/open-plan.ts';
import type { OpenPlan } from '../domain/open-plan.ts';
import type { Collect } from './collect.ts';
import type { Done } from './done.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import { collectStartOf } from '../domain/run-state.ts';
import { readCollect } from './read-collect.ts';
import { readRunState } from './read-run-state.ts';

export type OpenPlanDeps = { readonly files: Files; readonly clock: Clock; readonly home: string };

// The state names the start of the closed collect to the second.
const MS_IN_SECOND = 1000;
const pathOf = (home: string): string => `${home}/open-plan.json`;

const planAt = async ({ files, home }: Omit<OpenPlanDeps, 'clock'>): Promise<OpenPlan | undefined> => {
  const text = await files.readText(pathOf(home));
  return text.ok ? parseOpenPlan(text.value) : undefined;
};

// For a background update: is a plan being made in this workspace now?
export const isPlanMade = async (deps: OpenPlanDeps): Promise<boolean> => isPlanOpen(await planAt(deps), deps.clock.now());

// A collect that failed leaves the plan of another run as it was. When that run wrote or closed its plan in the meantime, there is
// nothing to put back.
const giveBack = async (deps: OpenPlanDeps, own: string, earlier: OpenPlan | undefined): Promise<void> => {
  const now = await deps.files.readText(pathOf(deps.home));
  if (!now.ok || now.value !== own) return;
  const state = await readRunState(deps.files, deps.home);
  const closed = state.ok && state.value !== undefined ? Date.parse(collectStartOf(state.value)) : 0;
  const isClosed = earlier !== undefined && earlier.startedAt !== null && Date.parse(earlier.startedAt) < closed + MS_IN_SECOND;
  if (earlier === undefined || isClosed || !isPlanOpen(earlier, deps.clock.now())) await deps.files.remove(pathOf(deps.home));
  else await deps.files.writeText(pathOf(deps.home), openPlanText(earlier));
};

// The plan is open from the start of its collect. A collect that did not update the store gives it free: a background update
// can then do what this one could not. A file that cannot be written costs only this: the background does not step aside.
export const createOpeningCollect =
  ({ files, clock, home }: OpenPlanDeps, collect: Collect): Collect =>
  async (plugins) => {
    const keep = async (startedAt: string | null): Promise<string> => {
      const text = openPlanText({ at: clock.now().toISOString(), startedAt });
      await files.writeText(pathOf(home), text);
      return text;
    };
    const earlier = await planAt({ files, home });
    const own = await keep(null);
    const collected = await collect(plugins);
    if (collected.ok && collected.value.ok) await keep(collected.value.startedAt);
    else await giveBack({ files, clock, home }, own, earlier);
    return collected;
  };

// The close of a run ends its plan, and not the plan that another run opened since.
const endPlan = async (deps: Omit<OpenPlanDeps, 'clock'>, collectFile: string): Promise<void> => {
  const [collected, open] = [await readCollect(deps.files, collectFile), await planAt(deps)];
  if (collected.ok && open?.startedAt === collected.value.record.startedAt) await deps.files.remove(pathOf(deps.home));
};

export const createClosingDone =
  (deps: Omit<OpenPlanDeps, 'clock'>, done: Done): Done =>
  async (collectFile, close) => {
    const closed = await done(collectFile, close);
    if (closed.ok) await endPlan(deps, collectFile);
    return closed;
  };
