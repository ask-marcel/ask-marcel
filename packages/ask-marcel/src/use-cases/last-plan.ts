import { isPlanName, itemNumbersIn, latestPlanName } from '../domain/plan-file.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Files } from './ports/files.ts';

// The first number over each item that the last plan shows. 1: there is no plan, or no item in it. A plan that is there and cannot be
// read is an error: a number taken without it could be the one of other work.
export const numberAfterPlan = async (files: Files, workspace: string): Promise<Result<number, string>> => {
  const names = await files.listFileNames(workspace);
  if (!names.ok) return err(`${workspace} (${names.error.message})`);
  const name = latestPlanName(names.value.filter((one) => isPlanName(one)));
  if (name === undefined) return ok(1);
  const text = await files.readText(`${workspace}/${name}`);
  return text.ok ? ok(Math.max(0, ...itemNumbersIn(text.value)) + 1) : err(`${workspace}/${name} (${text.error.message})`);
};
