import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import { weekdaysAround } from '../domain/zone-time.ts';
import type { ToolsFound } from './find-tools.ts';
import { findTools, PACKAGE_TOOLS } from './find-tools.ts';
import type { OwnerNow } from './owner-now.ts';
import type { StepError } from './ports/step-error.ts';
import type { Tools } from './ports/tools.ts';
import type { UpdateNotice } from './update-notice.ts';

export type PathsDeps = {
  readonly tools: Tools;
  readonly version: string;
  // The day, the weekday and the hour of the owner: one question runs no `check`, and a model calculates a weekday wrong.
  readonly ownerNow?: () => Promise<OwnerNow>;
  // The first command after an update of Ask Marcel lets the job of the background update start the new program.
  readonly correctJob?: () => Promise<void>;
  // The time of this use, for the background update that switches itself off when nobody uses Ask Marcel.
  readonly noteUse?: () => Promise<void>;
  // What the owner must hear when it did.
  readonly rested?: () => Promise<string | undefined>;
  // Not there when nothing may look for a new version. `start` begins the check in the background.
  readonly updates?: Pick<UpdateNotice, 'look'> & { readonly start: () => void };
};

export type ToolPaths = {
  readonly version: string;
  readonly ownerNow?: OwnerNow;
  // The weekday of each day from a week before the day of the owner to two weeks after it.
  readonly weekdays?: Readonly<Record<string, string>>;
  readonly tools: ToolsFound['found'];
  readonly missing: ToolsFound['missing'];
  readonly update?: string;
  readonly background?: string;
};

// What the first command of each run and each question does for the background update.
const jobNews = async ({ correctJob, noteUse, rested }: PathsDeps): Promise<Pick<ToolPaths, 'background'>> => {
  await correctJob?.();
  await noteUse?.();
  const notice = await rested?.();
  return notice === undefined ? {} : { background: notice };
};

// The agents start ask-marcel-office-read and -write themselves: this answer gives them the absolute paths,
// so that no agent depends on the PATH.
export const createPaths =
  (deps: PathsDeps): (() => Promise<Result<ToolPaths, StepError>>) =>
  async () => {
    const { found, missing } = await findTools(deps.tools, PACKAGE_TOOLS);
    const rested = await jobNews(deps);
    // Each run and each question begins here, so the check starts here. Nobody waits for it: its news come with the next `paths`.
    const news = await deps.updates?.look();
    if (news?.isDue === true) deps.updates?.start();
    const now = await deps.ownerNow?.();
    return ok({
      version: deps.version,
      ...(now !== undefined && { ownerNow: now, weekdays: weekdaysAround(now.day) }),
      tools: found,
      missing,
      ...(news !== undefined && news.notice !== null && { update: news.notice }),
      ...rested,
    });
  };
