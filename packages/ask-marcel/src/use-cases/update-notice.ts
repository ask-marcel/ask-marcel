import type { Computer } from '../domain/release-file.ts';
import { pageOf, releaseInFile, stepsFor, zipOf } from '../domain/release-file.ts';
import type { Release } from '../domain/release-name.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { UpdateState } from '../domain/update-state.ts';
import { isCheckDue, isLineDue, lineOf, localDay, namedOf, NEW_STATE, newerThan, noticeOf, stateOf, toldOf } from '../domain/update-state.ts';
import type { Alone } from './alone.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { ReleaseFeed } from './ports/release-feed.ts';
import type { StepError } from './ports/step-error.ts';

export type UpdateDeps = {
  readonly files: Pick<Files, 'readText' | 'writeText'>;
  readonly clock: Clock;
  readonly alone: Alone;
  readonly feed: ReleaseFeed;
  readonly stateFile: string;
  readonly installed: Release;
  readonly computer: Computer;
  // False: nothing here ever asks GitHub (the program runs from its source, or the computer has a rule against it).
  readonly mayAsk: boolean;
};

export type UpdateAnswer = {
  readonly installed: Release;
  readonly newest: Release | null;
  readonly isNewer: boolean;
  readonly page: string;
  readonly zip: string | null;
  readonly steps: ReadonlyArray<string>;
  readonly checks: 'on' | 'off';
  // The day on which GitHub gave its last answer. A try that failed does not change it.
  readonly checkedOn: string | null;
};

export type UpdateLine = { readonly line: string | null };

export type UpdateNotice = {
  // For `paths`: the version that the owner should hear about, and if a check is due. It reads one file and asks nobody.
  readonly look: () => Promise<{ readonly notice: Release | null; readonly isDue: boolean }>;
  // The check in the background.
  readonly check: () => Promise<Result<UpdateAnswer, StepError>>;
  // The owner hears about the version now: the quiet days start here, and only here.
  readonly tell: () => Promise<Result<UpdateAnswer, StepError>>;
  // One line for the last message of a scheduled run, or null. It waits for the check itself: an app that ends the programs of a command
  // with it cuts the check in the background. What fails here gives null, never an error: such a run has nobody who could do something.
  readonly line: () => Promise<UpdateLine>;
  readonly skip: (release: Release) => Promise<Result<UpdateAnswer, StepError>>;
  readonly turn: (checks: 'on' | 'off') => Promise<Result<UpdateAnswer, StepError>>;
};

const NOTHING = { notice: null, isDue: false };

const failed = (message: string): Result<never, StepError> => err({ step: 'update', cause: 'state', message });

// With no file yet, the checks are on. A file that cannot be read can hold the "stop" of the owner.
const readState = async (deps: UpdateDeps): Promise<Result<UpdateState, StepError>> => {
  const text = await deps.files.readText(deps.stateFile);
  if (text.ok) return ok(stateOf(text.value));
  return text.error.kind === 'not-found' ? ok(NEW_STATE) : failed(`cannot read ${deps.stateFile}: ${text.error.message}`);
};

const changeState = async (deps: UpdateDeps, change: (state: UpdateState) => UpdateState): Promise<Result<UpdateState, StepError>> =>
  deps.alone(async () => {
    const before = await readState(deps);
    if (!before.ok) return before;
    const after = change(before.value);
    if (after === before.value) return ok(after);
    const written = await deps.files.writeText(deps.stateFile, `${JSON.stringify(after, undefined, 2)}\n`);
    return written.ok ? ok(after) : failed(`cannot write ${deps.stateFile}: ${written.error.message}`);
  });

type DayNote = 'triedOn' | 'lineTriedOn';
type Ask = { readonly isDue: (state: UpdateState, today: string) => boolean; readonly notes: ReadonlyArray<DayNote> };

// The day is written before the question goes out: a check that fails, or that a kill cuts, is not done again on that day. Only
// the line of a scheduled run has its own note, so it can ask after a check that was cut: two questions on such a day. The question
// runs outside the lock, so an answer of the owner never waits for GitHub.
const askOnce = async (deps: UpdateDeps, { isDue, notes }: Ask): Promise<Result<UpdateState, StepError>> => {
  const today = localDay(deps.clock.now());
  const claim = { isOurs: false };
  const claimed = await changeState(deps, (state) => {
    claim.isOurs = deps.mayAsk && isDue(state, today);
    return claim.isOurs ? { ...state, ...Object.fromEntries(notes.map((note) => [note, today])) } : state;
  });
  if (!claimed.ok || !claim.isOurs) return claimed;
  const text = await deps.feed.read();
  const newest = text.ok ? releaseInFile(text.value) : undefined;
  return newest === undefined ? claimed : changeState(deps, (state) => ({ ...state, newest, checkedOn: today }));
};

const answerOf = (deps: UpdateDeps, state: UpdateState): UpdateAnswer => {
  const newer = newerThan(deps.installed, state);
  return {
    installed: deps.installed,
    newest: state.newest,
    isNewer: newer !== null,
    page: pageOf(newer),
    zip: zipOf(deps.computer),
    steps: newer === null ? [] : stepsFor(newer, deps.computer),
    checks: deps.mayAsk ? state.checks : 'off',
    checkedOn: state.checkedOn,
  };
};

const answered = async (deps: UpdateDeps, change: (state: UpdateState) => UpdateState): Promise<Result<UpdateAnswer, StepError>> => {
  const state = await changeState(deps, change);
  return state.ok ? ok(answerOf(deps, state.value)) : state;
};

const lineNow = async (deps: UpdateDeps): Promise<UpdateLine> => {
  if (!deps.mayAsk) return { line: null };
  await askOnce(deps, { isDue: isLineDue, notes: ['triedOn', 'lineTriedOn'] });
  const today = localDay(deps.clock.now());
  const found: { release: Release | null } = { release: null };
  // Two runs at the same moment: the second one finds the note of the first.
  const noted = await changeState(deps, (state) => {
    found.release = lineOf(state, deps.installed, today);
    return found.release === null ? state : namedOf(state, found.release, today);
  });
  // With no note, the line would come again in each run of the day.
  if (!noted.ok || found.release === null) return { line: null };
  return { line: `A new version of Ask Marcel is ready: ${found.release}. You have ${deps.installed}. Say "update Ask Marcel" if you want it.` };
};

export const createUpdateNotice = (deps: UpdateDeps): UpdateNotice => ({
  look: async () => {
    if (!deps.mayAsk) return NOTHING;
    const state = await readState(deps);
    if (!state.ok) return NOTHING;
    const today = localDay(deps.clock.now());
    return { notice: noticeOf(state.value, deps.installed, today), isDue: isCheckDue(state.value, today) };
  },
  check: async () => {
    const state = await askOnce(deps, { isDue: isCheckDue, notes: ['triedOn'] });
    return state.ok ? ok(answerOf(deps, state.value)) : state;
  },
  // An owner who asks for it gets an answer also after "stop", but not a second question to GitHub on the same day.
  tell: async () => {
    const state = await askOnce(deps, { isDue: ({ triedOn }, today) => triedOn !== today, notes: ['triedOn'] });
    if (!state.ok) return state;
    return answered(deps, (now) => {
      const newer = newerThan(deps.installed, now);
      return newer === null ? now : toldOf(now, newer, deps.clock.now());
    });
  },
  line: async () => lineNow(deps),
  skip: async (release) => answered(deps, (state) => ({ ...state, skipped: release })),
  turn: async (checks) => answered(deps, (state) => ({ ...state, checks })),
});
