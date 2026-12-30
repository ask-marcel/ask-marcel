import { endOfStatus, isSignedInSince, parseSignInAsked, signInAskedText } from '../domain/sign-in-asked.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Processes } from './ports/processes.ts';

export type SignInAskedDeps = {
  readonly files: Files;
  readonly processes: Processes;
  readonly clock: Clock;
  readonly workspace: string;
  // The folder of this user: all work folders have one sign-in.
  readonly userFolder: string;
};

export type AskedBefore = {
  // Did Microsoft ask for the person, and nobody signed in since?
  readonly isOpen: () => Promise<boolean>;
  readonly keep: () => Promise<void>;
};

// It reads the saved sign-in only: no window, no network.
const STATUS: ReadonlyArray<string> = ['ask-marcel-office-auth', 'status', '--output=json'];
const STATUS_LIMIT_MS = 60_000;

export const createAskedBefore = ({ files, processes, clock, workspace, userFolder }: SignInAskedDeps): AskedBefore => {
  const path = `${userFolder}/sign-in-asked.json`;
  const endNow = async (): Promise<string | null> => {
    const run = await processes.run(STATUS, { cwd: workspace, timeoutMs: STATUS_LIMIT_MS, wholeStdout: true });
    return run.ok ? endOfStatus(run.value.output) : null;
  };
  return {
    isOpen: async () => {
      const text = await files.readText(path);
      const asked = text.ok ? parseSignInAsked(text.value) : undefined;
      if (asked === undefined) return false;
      if (!isSignedInSince(asked, await endNow())) return true;
      await files.remove(path);
      return false;
    },
    // When it cannot be written, the auth tool still waits some hours before the next window.
    keep: async () => {
      await files.writeText(path, signInAskedText({ at: clock.now().toISOString(), endsAt: await endNow() }));
    },
  };
};
