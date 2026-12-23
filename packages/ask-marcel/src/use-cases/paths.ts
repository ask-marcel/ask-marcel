import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import type { ToolsFound } from './find-tools.ts';
import { findTools, PACKAGE_TOOLS } from './find-tools.ts';
import type { StepError } from './ports/step-error.ts';
import type { Tools } from './ports/tools.ts';

export type PathsDeps = { readonly tools: Tools; readonly version: string };

export type ToolPaths = { readonly version: string; readonly tools: ToolsFound['found']; readonly missing: ToolsFound['missing'] };

// The agents start ask-marcel-office-read and -write themselves: this answer gives them the absolute paths,
// so that no agent depends on the PATH.
export const createPaths =
  (deps: PathsDeps): (() => Promise<Result<ToolPaths, StepError>>) =>
  async () => {
    const { found, missing } = await findTools(deps.tools, PACKAGE_TOOLS);
    return ok({ version: deps.version, tools: found, missing });
  };
