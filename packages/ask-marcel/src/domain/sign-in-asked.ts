import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `sign-in-asked.json` in the folder of this user: Microsoft asked for the person, in a window that opened by itself. Each such window can
// send a request to a phone, so what starts by itself opens no other one until the person signed in.
// `endsAt`: the end of the sign-in at that time, or null when it was not known. A new sign-in has another end.
export type SignInAsked = { readonly at: string; readonly endsAt: string | null };

export const parseSignInAsked = (text: string): SignInAsked | undefined => {
  const { at, endsAt } = jsonFieldsOf(text);
  return isTime(at) ? { at, endsAt: isTime(endsAt) ? endsAt : null } : undefined;
};
export const signInAskedText = (asked: SignInAsked): string => `${JSON.stringify(asked, undefined, 2)}\n`;

// The end of the sign-in in the answer of `ask-marcel-office-auth status`, or null: nobody is signed in, or the end is not known.
export const endOfStatus = (output: string): string | null => {
  const { session } = new Object(jsonFieldsOf(output)['data']) as Readonly<Record<string, unknown>>;
  const { endsAt } = new Object(session) as Readonly<Record<string, unknown>>;
  return isTime(endsAt) ? endsAt : null;
};

// With an end that is not known now, nobody can say that the person signed in.
export const isSignedInSince = (asked: SignInAsked, endsAt: string | null): boolean => endsAt !== null && endsAt !== asked.endsAt;
