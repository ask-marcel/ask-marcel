import { isPlanName, itemNumbersIn, latestPlanName } from '../domain/plan-file.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Files } from './ports/files.ts';

// `highest`: the highest number of an item that the plan shows, or 0.
export type LastPlan = { readonly path: string; readonly highest: number };

// Undefined: this folder has no plan. A plan that is there and cannot be read is an error: nobody knows which work it shows, and a number
// taken without it could be the one of other work. The error names the file and the reason.
export const lastPlanAt = async (files: Files, workspace: string): Promise<Result<LastPlan | undefined, string>> => {
  const names = await files.listFileNames(workspace);
  if (!names.ok) return names.error.kind === 'not-found' ? ok(undefined) : err(`${workspace} (${names.error.message})`);
  const name = latestPlanName(names.value.filter((one) => isPlanName(one)));
  if (name === undefined) return ok(undefined);
  const path = `${workspace}/${name}`;
  const text = await files.readText(path);
  return text.ok ? ok({ path, highest: Math.max(0, ...itemNumbersIn(text.value)) }) : err(`${path} (${text.error.message})`);
};

export const planUnread = (error: string): string => `the last plan cannot be read now: ${error}`;
export const PLAN_WAY_ON = 'Try again, or move this plan to another folder';
