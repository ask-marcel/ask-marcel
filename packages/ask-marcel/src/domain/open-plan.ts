import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `.marcel/open-plan.json`: a plan is being made. A background update steps aside while it is open. It keeps nobody else
// out: each collect writes its own one, and it ends by itself.
export type OpenPlan = { readonly at: string; readonly startedAt: string | null };

// A plan that was left open, or an app that was killed, holds the background back for two hours at most.
const OPEN_MS = 7_200_000;

export const openPlanText = (plan: OpenPlan): string => `${JSON.stringify(plan)}\n`;

export const parseOpenPlan = (text: string): OpenPlan | undefined => {
  const { at, startedAt } = jsonFieldsOf(text);
  return isTime(at) ? { at, startedAt: isTime(startedAt) ? startedAt : null } : undefined;
};

// A time in the future is of a clock that was changed since: it could hold the background back for days.
export const isPlanOpen = (plan: OpenPlan | undefined, now: Date): boolean => {
  const age = plan === undefined ? -1 : now.getTime() - Date.parse(plan.at);
  return age >= 0 && age < OPEN_MS;
};
