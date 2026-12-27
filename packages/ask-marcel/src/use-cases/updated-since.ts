import type { BackgroundLog, BackgroundRun } from '../domain/background-log.ts';
import { failureForOwner, withoutOwnerFailures } from '../domain/background-log.ts';
import type { Background } from '../domain/background.ts';
import { isTime } from '../domain/run-state.ts';
import { whyNothingRead } from '../domain/small-fetch.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';
import { problemsAfter } from './small-fetch.ts';
import { syncedSources } from './synced-sources.ts';

type Copy = { readonly files: Files; readonly store: string };

const MS_IN_SECOND = 1000;
const endOf = ({ at, seconds = 0 }: BackgroundRun): number => Date.parse(at) + (seconds + 1) * MS_IN_SECOND;

// Did another update read something after the end of this one, for example the one of a plan? Then the owner signed in again. A
// later start of the background that failed is not such an update.
const isUpdatedSince = async ({ files, store }: Copy, { runs }: BackgroundLog, failure: BackgroundRun): Promise<boolean> => {
  const text = await files.readText(`${store}/.last-update.json`);
  const { at, last_run: lastRun } = jsonFieldsOf(text.ok ? text.value : '');
  if (!isTime(lastRun)) return false;
  const time = Date.parse(lastRun);
  if (time <= endOf(failure) || runs.some((run) => time >= Date.parse(run.at) && time <= endOf(run))) return false;
  const problems = await problemsAfter({ files, store }, new Date(time), 0);
  return whyNothingRead(problems ?? '', await syncedSources(files, store), at !== lastRun) === undefined;
};

// The log without a sign-in that needed the owner, when an update worked since.
export const currentLog = async (copy: Copy, log: BackgroundLog, background: Background | undefined, zone: string): Promise<BackgroundLog> => {
  const failure = background === undefined ? undefined : failureForOwner(log, background, zone);
  return failure !== undefined && (await isUpdatedSince(copy, log, failure)) ? withoutOwnerFailures(log) : log;
};
