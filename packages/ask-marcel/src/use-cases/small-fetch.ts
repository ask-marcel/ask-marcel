import { keepRunsFlags } from '../domain/problem-file.ts';
import { isTime } from '../domain/run-state.ts';
import { hasNewProblem, isFresh, isSmallKindFailing, SMALL_FLAGS } from '../domain/small-fetch.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import { lastUpdateOf } from './failed-sources.ts';
import { chosenSources } from './first-copy.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Processes } from './ports/processes.ts';

export type SmallFetchDeps = {
  readonly files: Files;
  readonly processes: Processes;
  readonly clock: Clock;
  readonly store: string;
  readonly workspace: string;
  readonly isBackground?: boolean;
};

// The last complete update: its start, and the text of its problem file.
export type LastComplete = { readonly at: string; readonly text: string };

// Ten minutes. It asks for the news of some hours at most, and a complete update follows when it is stopped.
const LIMIT_MS = 600_000;
// It ends by itself before that. It does not look for new places, so 2 minutes are enough for its report.
const TIME_FLAGS = ['--time-limit', '8'];
const [ALL_GOOD, SOME_FAILED] = [0, 3];

// The last complete update, when a small fetch is enough after it. Nothing when it is too old, when a source of the small
// fetch fails, or when the first copy still misses a source: each update goes on with that one. In the background only the age
// counts: a complete one comes there every two hours, and one bad chat must not make each start a complete one.
export const freshCopy = async ({ files, store, isBackground }: Pick<SmallFetchDeps, 'files' | 'store' | 'isBackground'>, now: Date): Promise<LastComplete | undefined> => {
  const last = await lastUpdateOf(files, store);
  if (last === undefined || !isFresh(last.at, now)) return undefined;
  if (isBackground === true) return last;
  if (isSmallKindFailing(last.text)) return undefined;
  const chosen = await chosenSources({ files, store });
  return (chosen?.missing.length ?? 0) > 0 ? undefined : last;
};

// The problem file of the run that ended last. Undefined: that run is not the small fetch, or its problems are not known.
export const problemsAfter = async ({ files, store }: Pick<SmallFetchDeps, 'files' | 'store'>, started: Date, exitCode: number): Promise<string | undefined> => {
  const last = await files.readText(`${store}/.last-update.json`);
  const { last_run: run } = jsonFieldsOf(last.ok ? last.value : '');
  if (!isTime(run) || Date.parse(run) < started.getTime()) return undefined;
  const text = await files.readText(`${store}/_runs/${new Date(run).toISOString().replaceAll(':', '-')}/problems.jsonl`);
  if (text.ok) return text.value;
  return exitCode === ALL_GOOD && text.error.kind === 'not-found' ? '' : undefined;
};

// Mail, calendar, chats and tasks only. False: a complete update must follow, because this one did not end well, or because
// it met a problem that the plan would not name. In the background there is no plan: the small fetch of the next plan meets the
// problem too, and brings the complete update.
export const smallFetch = async (deps: SmallFetchDeps, complete: LastComplete, added: ReadonlyArray<string>): Promise<boolean> => {
  const started = deps.clock.now();
  const command = ['ask-marcel-office-sync', 'update', '--out', deps.store, ...keepRunsFlags, ...SMALL_FLAGS, ...TIME_FLAGS, ...added];
  const run = await deps.processes.run(command, { cwd: deps.workspace, timeoutMs: LIMIT_MS });
  if (!run.ok || ![ALL_GOOD, SOME_FAILED].includes(run.value.exitCode)) return false;
  if (deps.isBackground === true) return true;
  const problems = await problemsAfter(deps, started, run.value.exitCode);
  return problems !== undefined && !hasNewProblem(problems, complete.text);
};
