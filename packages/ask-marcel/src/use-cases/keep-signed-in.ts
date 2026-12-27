import type { Plugin } from '../domain/plugin.ts';
import type { Result } from '../domain/result.ts';
import { ok } from '../domain/result.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Collect, CollectSummary } from './collect.ts';
import type { Logger } from './ports/logger.ts';
import type { Processes, ProcessRun } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';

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

export type SignInCheck =
  | { readonly status: 'ok'; readonly renewed: boolean; readonly endsAt: string | null }
  // Microsoft asks for the password or the second factor: only the owner can sign in.
  | { readonly status: 'needs-owner'; readonly reason: string }
  // The computer has no browser that can open the sign-in. The reason names the command that installs one.
  | { readonly status: 'needs-browser'; readonly reason: string }
  // This check renewed nothing (no network, an older auth tool): a later run checks again.
  | { readonly status: 'not-checked'; readonly reason: string };

export type SignedInSummary = CollectSummary & { readonly signIn: SignInCheck };

export type SignedInCollectDeps = {
  readonly processes: Processes;
  readonly logger: Logger;
  readonly workspace: string;
  readonly collect: Collect;
  readonly isStoreBusy: () => Promise<boolean>;
};

type Fields = Readonly<Record<string, unknown>>;
const fieldsOf = (value: unknown): Fields => new Object(value) as Fields;

const readCheck = ({ exitCode, output }: ProcessRun): SignInCheck => {
  const { data, error, errorCode } = jsonFieldsOf(output);
  if (typeof error === 'string') return { status: FOR_THE_OWNER.get(errorCode) ?? 'not-checked', reason: error };
  const { renewed, session } = fieldsOf(data);
  if (typeof renewed !== 'boolean') return { status: 'not-checked', reason: `exit code ${exitCode}, with no answer that the program can read` };
  const { endsAt } = fieldsOf(session);
  return { status: 'ok', renewed, endsAt: typeof endsAt === 'string' ? endsAt : null };
};

const checkSignIn = async (deps: SignedInCollectDeps): Promise<SignInCheck> => {
  if (await deps.isStoreBusy()) return { status: 'not-checked', reason: 'a store sync runs and uses the sign-in' };
  const run = await deps.processes.run(CHECK, { cwd: deps.workspace, timeoutMs: CHECK_LIMIT_MS, wholeStdout: true });
  return run.ok ? readCheck(run.value) : { status: 'not-checked', reason: run.error.message };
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
