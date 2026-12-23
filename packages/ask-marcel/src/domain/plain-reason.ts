// Why a source failed, in words for the owner. The raw text of ask-marcel-office-sync can hold a path, an id or a request:
// it stays in the digest. The first pattern that fits gives the words.

const AGAIN = 'Ask Marcel tries again by itself.';
const REASONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/auth login|refresh failed|not signed in|sign in again/i, 'your sign-in to Microsoft ended. Sign in again.'],
  [/fetch failed|unable to connect|network request failed|ENOTFOUND|EAI_AGAIN|ECONN|ENETUNREACH|socket/i, `there was no network. ${AGAIN}`],
  [/access ?denied|forbidden|unauthorized|HTTP 40[13]\b|missing scope|insufficient privileges|RequestDenied/i, 'Microsoft refused the access.'],
  [/throttl|too ?many|HTTP (?:429|50\d)\b|limit ?reached|unavailable|busy|bad gateway/i, `Microsoft is busy. ${AGAIN}`],
  [/time(?:d )?out|no answer|request aborted/i, `Microsoft did not answer. ${AGAIN}`],
  [/no \w+ chosen for /, 'no part of it is chosen for the copy.'],
  [/write-failed|EACCES|EPERM|EBUSY|ENOSPC/, `Ask Marcel could not write to your disk. ${AGAIN}`],
];

export const plainReason = (raw: string): string => REASONS.find(([pattern]) => pattern.test(raw))?.[1] ?? `Ask Marcel does not know why. ${AGAIN}`;
