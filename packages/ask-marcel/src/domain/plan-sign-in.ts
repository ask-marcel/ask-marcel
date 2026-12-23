import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { localOf } from './zone-time.ts';

// The check of the Microsoft sign-in that `collect` made, as the plan shows it. A company can end a sign-in earlier
// than the time that the auth tool knows, so the plan says "at the latest".

export type PlanSignIn = { readonly status: 'ok'; readonly endsAt: string | null } | { readonly status: 'needs-owner' } | { readonly status: 'not-checked' };

const NEEDS_OWNER =
  '**Ask Marcel needs you to sign in.** Microsoft can ask for your password or your second factor. Start a run with Ask Marcel, and sign in when the window opens.';

// The `signIn` field of the collect summary, or null when an older collect wrote none.
export const signInOf = (collectText: string): PlanSignIn | null => {
  const { status, endsAt } = new Object(jsonFieldsOf(collectText)['signIn']) as Readonly<Record<string, unknown>>;
  if (status === 'ok') return { status, endsAt: isTime(endsAt) ? endsAt : null };
  return status === 'needs-owner' || status === 'not-checked' ? { status } : null;
};

const endLine = (endsAt: string | null, zone: string): string => {
  if (endsAt === null) return '- Sign-in: good, end not known';
  const local = localOf(endsAt, zone);
  return `- Sign-in: ends ${local.day} ${local.time} at the latest; a run in its last 2 hours renews it`;
};

// The request to the owner: the first lines under the title, so that nobody can miss it.
export const signInRequest = (signIn: PlanSignIn | null | undefined): ReadonlyArray<string> => (signIn?.status === 'needs-owner' ? [NEEDS_OWNER, ''] : []);

// The line of the header. The request says it all when the owner is needed.
export const signInLine = (signIn: PlanSignIn | null | undefined, zone: string): ReadonlyArray<string> => {
  if (signIn?.status === 'ok') return [endLine(signIn.endsAt, zone)];
  return signIn?.status === 'not-checked' ? ['- Sign-in: not checked in this run'] : [];
};
