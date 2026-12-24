// Why a source failed, in words for the owner. The raw text of ask-marcel-office-sync can hold a path, an id or a request:
// it stays in the digest. The first pattern that fits gives the words. The causes that hold the name of a source come first,
// from their start, because a name can have any word in it.

const AGAIN = 'Ask Marcel tries again by itself.';
const NOT_KNOWN = 'Ask Marcel does not know why. If this line stays for some days, ask for help.';
const NO_NETWORK = `there was no network. ${AGAIN}`;
// The sync tool looks for the name that a set-up gave it, in the lists of the owner.
const NOT_FOUND = 'Ask Marcel did not find it. Look at the name, then ask for it again.';
const MANY_CHATS = 'More than one chat has this name. Give more of the name, then ask for it again.';
// Only another name helps: no later run finds the source.
export const isWrongName = (reason: string): boolean => reason === NOT_FOUND || reason === MANY_CHATS;
const REASONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^no (?:team|group|To Do list|notebook|plan|site|chat) (?:you|of yours) /, NOT_FOUND],
  [/ names \d+ chats, give more of the name /, MANY_CHATS],
  [/^no \w+ chosen for /, 'no part of it is chosen for the copy.'],
  [/^another list has the folder |^the folder of the title /, 'another one has the same name. Give one of them a new name.'],
  [/^no record of the /, NOT_KNOWN],
  [/^this computer does not know the time zone /, 'this computer does not know the time zone of your chats. Update Ask Marcel, or use the computer that made the copy.'],
  [/\bENOSPC\b/, 'your disk is full. Make some space.'],
  [/write-failed|\b(?:EACCES|EPERM|EBUSY)\b/, 'Ask Marcel could not write to your disk. If this line stays for some days, ask for help.'],
  [/\binstall-browser\b/, 'Ask Marcel has no browser that it can open to sign in. Start a run with Ask Marcel to repair it.'],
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

// The sources of the owner alone: for them there is no other person to ask. A chat has other people, so a single one is not here.
const OWN_KINDS: ReadonlySet<string> = new Set(['mailbox', 'calendar', 'todo']);
const REFUSED = 'Microsoft refused the access.';
export const SWITCHED_OFF = 'Perhaps it is switched off for your account.';

export const plainReason = (raw: string): string => {
  const cause = raw.replaceAll(REQUEST, ' ');
  return REASONS.find(([pattern]) => pattern.test(cause))?.[1] ?? NOT_KNOWN;
};

// The same, for a source with its name. `part`: one chat, or one channel, of it.
export const reasonFor = ({ kind, part }: { readonly kind: string; readonly part?: string }, raw: string): string => {
  const why = plainReason(raw);
  const isOwn = OWN_KINDS.has(kind) || (kind === 'chats' && part === undefined);
  return isOwn && why.startsWith(REFUSED) ? `${REFUSED} ${SWITCHED_OFF} ${AGAIN}` : why;
};
