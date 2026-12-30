import type { SignInAsked } from '../domain/sign-in-asked.ts';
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
  // What a check of the sign-in found: a request is kept, and a sign-in that works ends it.
  readonly note: (status: string) => Promise<void>;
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
  const askedNow = async (): Promise<SignInAsked | undefined> => {
    const text = await files.readText(path);
    return text.ok ? parseSignInAsked(text.value) : undefined;
  };
  // When it cannot be written, the auth tool still waits some hours before the next window.
  const keep = async (): Promise<unknown> => {
    // With no answer now, the end of the request before stays: else the same old end would look like a new sign-in.
    const [now, before] = [await endNow(), await askedNow()];
    return files.writeText(path, signInAskedText({ at: clock.now().toISOString(), endsAt: now ?? before?.endsAt ?? null }));
  };
  return {
    isOpen: async () => {
      const asked = await askedNow();
      if (asked === undefined) return false;
      if (!isSignedInSince(asked, await endNow())) return true;
      await files.remove(path);
      return false;
    },
    note: async (status) => {
      if (status === 'needs-owner') await keep();
      // The person can have signed in just before the request was noted: then the note has the end of the good sign-in.
      else if (status === 'ok') await files.remove(path);
    },
  };
};
