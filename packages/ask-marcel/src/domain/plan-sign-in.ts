import type { Failed } from './failed-source.ts';
import { isSignInReason } from './plain-reason.ts';
import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { localOf } from './zone-time.ts';

// The check of the Microsoft sign-in that `collect` made, as the plan shows it. A company can end a sign-in earlier
// than the time that the auth tool knows, so the plan says "at the latest".

export type PlanSignIn =
  | { readonly status: 'ok'; readonly endsAt: string | null }
  | { readonly status: 'needs-owner' }
  | { readonly status: 'needs-browser'; readonly command: string }
  | { readonly status: 'not-checked' };

const NEEDS_OWNER =
  '**Ask Marcel needs you to sign in.** Microsoft can ask for your password or your second factor. Start a run with Ask Marcel, and sign in when the window opens.';

// The auth tool gives the command in its reason, with the program of this package. It knows if a browser is missing, or only
// libraries of the system.
const INSTALL = /`([^`]* install-browser(?: --with-deps)?)`/;
const SHORT_COMMAND = 'ask-marcel-office-auth install-browser';
const commandIn = (reason: unknown): string => (typeof reason === 'string' ? INSTALL.exec(reason)?.[1] : undefined) ?? SHORT_COMMAND;

const browserRequest = (command: string): string => {
  const run = `\`${command}\` in ${command.startsWith('& ') ? 'PowerShell' : 'a terminal'}`;
  if (command.endsWith(' --with-deps')) return `**Ask Marcel cannot open its browser to sign in:** run ${run}, to install the missing parts of the system.`;
  return `**Ask Marcel finds no browser to sign in:** install Edge or Chrome, or run ${run} (it downloads about 300 MB).`;
};

// The `signIn` field of the collect summary, or null when an older collect wrote none.
export const signInOf = (collectText: string): PlanSignIn | null => {
  const { status, endsAt, reason } = new Object(jsonFieldsOf(collectText)['signIn']) as Readonly<Record<string, unknown>>;
  if (status === 'ok') return { status, endsAt: isTime(endsAt) ? endsAt : null };
  if (status === 'needs-browser') return { status, command: commandIn(reason) };
  return status === 'needs-owner' || status === 'not-checked' ? { status } : null;
};

const endLine = (endsAt: string | null, zone: string): string => {
  if (endsAt === null) return '- Sign-in: good, end not known';
  const local = localOf(endsAt, zone);
  return `- Sign-in: ends ${local.day} ${local.time} at the latest; a run in its last 2 hours renews it`;
};

// The request to the owner: the first lines under the title, so that nobody can miss it.
export const signInRequest = (signIn: PlanSignIn | null | undefined): ReadonlyArray<string> => {
  if (signIn?.status === 'needs-browser') return [browserRequest(signIn.command), ''];
  return signIn?.status === 'needs-owner' ? [NEEDS_OWNER, ''] : [];
};

type Source = { readonly source: string; readonly status: string; readonly reason?: string };

// With no browser, the sources that need the sign-in did not run. The request says why, so none of them is a fault of its own.
export const withoutBrowserFaults = (signIn: PlanSignIn | null | undefined, sources: ReadonlyArray<Source>): ReadonlyArray<Source> =>
  signIn?.status === 'needs-browser'
    ? sources.map((one) => (one.reason !== undefined && isSignInReason(one.reason) ? { source: one.source, status: 'waits for the browser' } : one))
    : sources;

export const failedBesideBrowser = (signIn: PlanSignIn | null | undefined, failed: Failed): Failed => {
  const sources = failed.sources.filter((one) => !isSignInReason(one.reason));
  return signIn?.status !== 'needs-browser' || sources.length === failed.sources.length ? failed : { sources };
};

// The line of the header. The request says it all when the owner is needed.
export const signInLine = (signIn: PlanSignIn | null | undefined, zone: string): ReadonlyArray<string> => {
  if (signIn?.status === 'ok') return [endLine(signIn.endsAt, zone)];
  return signIn?.status === 'not-checked' ? ['- Sign-in: not checked in this run'] : [];
};
