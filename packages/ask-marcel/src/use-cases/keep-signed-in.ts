import type { Plugin } from '../domain/plugin.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Collect, CollectSummary } from './collect.ts';
import type { Logger } from './ports/logger.ts';
import type { Processes, ProcessRun } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';
import type { AskedBefore } from './sign-in-asked.ts';

// The auth tool decides if the sign-in is close to its end, renews it with no password, and never waits for a
// person. The limit holds one sign-in of another program (7 minutes at most), then its own (4 minutes for the browser
// and 35 seconds for its close), and some time to save the tokens.
const CHECK: ReadonlyArray<string> = ['ask-marcel-office-auth', 'login', '--keep-alive', '--output=json'];
const CHECK_LIMIT_MS = 780_000;
// What the owner must do, by the error code of the auth tool. A later run can pass after each other code.
const FOR_THE_OWNER: ReadonlyMap<unknown, 'needs-owner' | 'needs-browser'> = new Map([
  ['sign_in_needs_person', 'needs-owner'],
  ['browser_missing', 'needs-browser'],
]);

// A window opened, and nobody and nothing answered it: an empty or slow page, or somebody closed it. The other failures of this check open
// none (no network, a try a short time ago), and only the text of the auth tool tells the two apart.
const WINDOW_WITH_NO_ANSWER = 'The sign-in could not renew itself this time';
const BROWSER_TOO_SLOW = 'browser_launch_timeout';
// The words of the auth tool that this file looks for. The build of the package stops when the tool that goes in does not have one.
export const WORDS_OF_AUTH: ReadonlyArray<string> = [WINDOW_WITH_NO_ANSWER, BROWSER_TOO_SLOW, ...FOR_THE_OWNER.keys().map(String)];
const HELD_REASON = 'the last windows of the sign-in brought nothing, so the next one waits some hours';

const ASKED_REASON = 'Microsoft asked for your password or your phone, and nobody signed in since. So no window opens by itself.';

export type SignInCheck =
  | { readonly status: 'ok'; readonly renewed: boolean; readonly endsAt: string | null }
  // Microsoft asks for the password or the second factor: only the owner can sign in.
  | { readonly status: 'needs-owner'; readonly reason: string }
  // The computer has no browser that can open the sign-in. The reason names the command that installs one.
  | { readonly status: 'needs-browser'; readonly reason: string }
  // This check renewed nothing (no network, an older auth tool): a later run checks again.
  | { readonly status: 'not-checked'; readonly reason: string; readonly hadWindow?: true };

export type SignedInSummary = CollectSummary & { readonly signIn: SignInCheck };

export type SignedInCollectDeps = {
  readonly processes: Processes;
  readonly logger: Logger;
  readonly workspace: string;
  readonly collect: Collect;
  readonly isStoreBusy: () => Promise<boolean>;
  // False: this run opens no window. It goes on with the sign-in that is there.
  readonly mayOpenWindow?: boolean;
  // Did Microsoft ask for the person before? Not there: nothing keeps it.
  readonly asked?: AskedBefore;
  // The background update and the morning plan start by themselves. After such a request, they open no window until the person signed in.
  readonly isUnattended?: boolean;
};

type Fields = Readonly<Record<string, unknown>>;
const fieldsOf = (value: unknown): Fields => new Object(value) as Fields;

const readCheck = ({ exitCode, output }: ProcessRun): SignInCheck => {
  const { data, error, errorCode } = jsonFieldsOf(output);
  if (typeof error === 'string') {
    const hadWindow = errorCode === BROWSER_TOO_SLOW || error.startsWith(WINDOW_WITH_NO_ANSWER);
    return { status: FOR_THE_OWNER.get(errorCode) ?? 'not-checked', reason: error, ...(hadWindow && { hadWindow }) };
  }
  const { renewed, session } = fieldsOf(data);
  if (typeof renewed !== 'boolean') return { status: 'not-checked', reason: `exit code ${exitCode}, with no answer that the program can read` };
  const { endsAt } = fieldsOf(session);
  return { status: 'ok', renewed, endsAt: typeof endsAt === 'string' ? endsAt : null };
};

const checkSignIn = async (deps: SignedInCollectDeps): Promise<SignInCheck> => {
  if (deps.isUnattended === true && (await deps.asked?.isOpen()) === true) return { status: 'needs-owner', reason: ASKED_REASON };
  if (deps.mayOpenWindow === false) return { status: 'not-checked', reason: HELD_REASON };
  if (await deps.isStoreBusy()) return { status: 'not-checked', reason: 'a store sync runs and uses the sign-in' };
  const run = await deps.processes.run(CHECK, { cwd: deps.workspace, timeoutMs: CHECK_LIMIT_MS, wholeStdout: true });
  const check: SignInCheck = run.ok ? readCheck(run.value) : { status: 'not-checked', reason: run.error.message };
  if (check.status === 'needs-owner') await deps.asked?.keep();
  return check;
};

export type SignedInCollect = (plugins: ReadonlyArray<Plugin>) => Promise<Result<SignedInSummary, StepError>>;

// The sign-in is checked before the sources, in each run. A check that fails never stops the collect: the sign-in can
// still work for some time, and the sources that need no sign-in are read.
export const createSignedInCollect =
  (deps: SignedInCollectDeps): SignedInCollect =>
  async (plugins) => {
    const signIn = await checkSignIn(deps);
    deps.logger.info('signIn.checked', { status: signIn.status });
    const collected = await deps.collect(plugins);
    return collected.ok ? ok({ ...collected.value, signIn }) : collected;
  };
