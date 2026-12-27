import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import type { ToolsFound } from './find-tools.ts';
import { findTools, PACKAGE_TOOLS } from './find-tools.ts';
import type { StepError } from './ports/step-error.ts';
import type { Tools } from './ports/tools.ts';
import type { UpdateNotice } from './update-notice.ts';

export type PathsDeps = {
  readonly tools: Tools;
  readonly version: string;
  // The first command after an update of Ask Marcel lets the job of the background update start the new program.
  readonly correctJob?: () => Promise<void>;
  // Not there when nothing may look for a new version. `start` begins the check in the background.
  readonly updates?: Pick<UpdateNotice, 'look'> & { readonly start: () => void };
};

export type ToolPaths = { readonly version: string; readonly tools: ToolsFound['found']; readonly missing: ToolsFound['missing']; readonly update?: string };

// The agents start ask-marcel-office-read and -write themselves: this answer gives them the absolute paths,
// so that no agent depends on the PATH.
export const createPaths =
  (deps: PathsDeps): (() => Promise<Result<ToolPaths, StepError>>) =>
  async () => {
    const { found, missing } = await findTools(deps.tools, PACKAGE_TOOLS);
    await deps.correctJob?.();
    // Each run and each question begins here, so the check starts here. Nobody waits for it: its news come with the next `paths`.
    const news = await deps.updates?.look();
    if (news?.isDue === true) deps.updates?.start();
    return ok({ version: deps.version, tools: found, missing, ...(news !== undefined && news.notice !== null && { update: news.notice }) });
  };
