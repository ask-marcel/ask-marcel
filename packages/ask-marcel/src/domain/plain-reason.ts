// Why a source failed, in words for the owner. The raw text of ask-marcel-office-sync can hold a path, an id or a request:
// it stays in the digest. The first pattern that fits gives the words. The causes that hold the name of a source come first,
// from their start, because a name can have any word in it.

const AGAIN = 'Ask Marcel tries again by itself.';
const NOT_KNOWN = 'Ask Marcel does not know why. If this line stays for some days, ask for help.';
const NO_NETWORK = `there was no network. ${AGAIN}`;
const REASONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^no \w+ chosen for /, 'no part of it is chosen for the copy.'],
  [/^another list has the folder |^the folder of the title /, 'another one has the same name. Give one of them a new name.'],
  [/^Teams said that there are more chats/, 'Teams did not give the list of all your chats. A chat that is not in the list is not in your copy.'],
  [/^no record of the /, NOT_KNOWN],
  [/^this computer does not know the time zone /, 'this computer does not know the time zone of your chats. Update Ask Marcel, or use the computer that made the copy.'],
  [/\bENOSPC\b/, 'your disk is full. Make some space.'],
  [/write-failed|\b(?:EACCES|EPERM|EBUSY)\b/, 'Ask Marcel could not write to your disk. If this line stays for some days, ask for help.'],
  [/auth login|refresh failed|not signed in|sign in again|HTTP 401\b/i, 'your sign-in to Microsoft ended. Sign in again.'],
  [/[nN]otFound\b|HTTP 404\b/, 'Microsoft does not find it any more. It was perhaps moved or deleted.'],
  [/\b(?:ENOTFOUND|EAI_AGAIN|ECONN[A-Z]+|ENETUNREACH)\b/, NO_NETWORK],
  [/fetch failed|unable to connect|network request failed|socket (?:hang up|connection)/i, NO_NETWORK],
  [
    /access ?denied|forbidden|unauthorized|notAllowed|HTTP 403\b|missing scope|insufficient privileges|RequestDenied/i,
    'Microsoft refused the access. Ask its owner to give you access.',
  ],
  [/throttl|too ?many|HTTP (?:429|50\d)\b|limit ?reached|unavailable|busy|bad gateway/i, `Microsoft is busy. ${AGAIN}`],
  [/timed? ?out|no answer|request aborted|serviceNotAvailable|generalException|InternalServerError/i, `Microsoft did not answer. ${AGAIN}`],
];
// A request or a path in the raw text can hold a name too. `(HTTP 403)` holds none, and it can be the only cause.
const REQUEST = /\((?!HTTP \d{3}\))[^()]*\)|\/\S+/g;

export const plainReason = (raw: string): string => {
  const cause = raw.replaceAll(REQUEST, ' ');
  return REASONS.find(([pattern]) => pattern.test(cause))?.[1] ?? NOT_KNOWN;
};
