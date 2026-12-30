// Why a source failed, in words for the owner. The raw text of ask-marcel-office-sync can hold a path, an id or a request:
// it stays in the digest. The first pattern that fits gives the words. The causes that hold the name of a source come first,
// from their start, because a name can have any word in it.

const AGAIN = 'Ask Marcel tries again by itself.';
const NOT_KNOWN = 'Ask Marcel does not know why. If this line stays for some days, ask for help.';
const NO_NETWORK = `there was no network. ${AGAIN}`;
// The sync tool looks for the name that a set-up gave it, in the lists of the owner.
const NOT_FOUND = 'Ask Marcel did not find it. Look at the name, then ask for it again.';
const MANY_CHATS = 'More than one chat has this name. Give more of the name, then ask for it again.';
const PART_OF_NAME = 'Ask Marcel needs the whole name of this chat. Give it, then ask for it again.';
// Only another name helps: no later run finds the source.
export const isWrongName = (reason: string): boolean => [NOT_FOUND, MANY_CHATS, PART_OF_NAME].includes(reason);

const NO_PART = 'no part of it is chosen for the copy.';
const DAMAGED = 'the record of its copy was damaged. Ask Marcel reads all of it again by itself.';
const NOT_WRITTEN = 'Ask Marcel could not write to your disk. If this line stays for some days, ask for help.';
const GONE = 'Microsoft does not find it any more. It was perhaps moved or deleted.';
const NOT_ITS_FOLDER = 'your copy has a folder with this name, and it is not known to be its own. Move that folder out of the copy, then ask for it again.';
// The messages of the sync tool with the name of a source, or the path of its folder, before or after the cause. Their own words
// tell them, so they are looked for in the whole text, and before each other cause.
const OWN_MESSAGES: ReadonlyArray<readonly [RegExp, string]> = [
  [
    / is damaged and does not say any more what it is the record of/,
    'the record of its copy is damaged, so nothing new comes in. Ask for it again. If it has a new name in Microsoft 365, use that name.',
  ],
  [/ is damaged\. A run that is no dry run /, DAMAGED],
  [/ is damaged, and nothing says any more whose files are in this folder| holds the files of another source with the name /, NOT_ITS_FOLDER],
  [
    / cannot be read \(.*\)\. (?:Another program can have it open|You can have no right to read it|(?:Nothing was copied, .*)?Close each program that uses this file)/,
    `Ask Marcel could not read the copy on your disk. Close the programs that use it. ${AGAIN}`,
  ],
  [
    / is damaged \(.*\)\. Nothing was copied, /,
    'the list of your chosen sources is damaged, so nothing was copied. Put an earlier version of the file .chosen-sources.json back. If you have none, delete the file and choose your sources again.',
  ],
  [
    / cannot be read\. A newer version of ask-marcel-office-sync wrote it\./,
    'a newer version of Ask Marcel wrote the list of your chosen sources, so nothing was copied. Update Ask Marcel, then run it again.',
  ],
  [/^nothing is asked for by /, NOT_KNOWN],
  [/ does not say .*; run with --since or --since-days to set it again/, NOT_KNOWN],
  [/^You have not chosen the (?:libraries|channels) of /, `${NO_PART} Ask for it again and say which parts.`],
  [/ is in your copy: the first copy was interrupted/, 'its first copy stopped before it was complete. Ask for it again.'],
  [/^no chat in the list that Teams gave is named /, `Teams did not give the whole list of your chats, and this one is not in it. Look at the name. ${AGAIN}`],
  [/ is a part of one name, give the whole name or the id: /, PART_OF_NAME],
];

const REASONS: ReadonlyArray<readonly [RegExp, string]> = [
  // The sync tool ended the source by itself, or this program stopped the sync tool.
  [/\btime (?:in|of) this run was over\b/, `there was not enough time for all of it in one update. ${AGAIN}`],
  [/^stopped after \d+ seconds/, `the update took too long and was stopped. What was read stays. ${AGAIN}`],
  [/Microsoft gave the same page of the list two times/, `Microsoft sent only a part of the list. ${AGAIN}`],
  [/^no (?:team|group|To Do list|notebook|plan|site|chat) (?:you|of yours) /, NOT_FOUND],
  [/ names \d+ chats, give more of the name /, MANY_CHATS],
  [/^no \w+ chosen for /, NO_PART],
  [/^another list has the folder |^the folder of the title /, 'another one has the same name. Give one of them a new name.'],
  [/^no record of the /, NOT_KNOWN],
  [/^this computer does not know the time zone /, 'this computer does not know the time zone of your chats. Update Ask Marcel, or use the computer that made the copy.'],
  [/\bENOSPC\b/, 'your disk is full. Make some space.'],
  [/write-failed|\b(?:EACCES|EPERM|EBUSY)\b/, NOT_WRITTEN],
  [/\binstall-browser\b/, 'Ask Marcel has no browser that it can open to sign in. Start a run with Ask Marcel to repair it.'],
  [/auth login|refresh failed|not signed in|sign in again|HTTP 401\b/i, 'your sign-in to Microsoft ended. Sign in again.'],
  [/[nN]otFound\b|HTTP 404\b/, GONE],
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
// The paths of the disk are the exception: they can have spaces, and the name of a source. The cause stands after the first one, and
// each other one stands between quotes, or at the end.
const BEFORE_CAUSE = /^(?:.*? )?(?:will not (?:write|read)|is damaged, and no copy of it could be made|cannot be read or written|cannot (?:make .*?\.lock|rename .*?\.json)): /;
const QUOTED_PATHS = /(\bE[A-Z]+: [^']*)'.*'/;
const PATH_AT_END = /(?:no such file: |a file is already at |outside the knowledge base |When this message stays, delete ).*/;
const REQUEST = /\((?!HTTP \d{3}\))[^()]*\)|\/\S+/g;

// The sources of the owner alone: for them there is no other person to ask. A chat has other people, so a single one is not here.
const OWN_KINDS: ReadonlySet<string> = new Set(['mailbox', 'calendar', 'todo']);
const REFUSED = 'Microsoft refused the access.';
export const SWITCHED_OFF = 'Perhaps it is switched off for your account.';

export const plainReason = (raw: string): string => {
  const own = OWN_MESSAGES.find(([pattern]) => pattern.test(raw));
  if (own !== undefined) return own[1];
  const cause = raw.replace(BEFORE_CAUSE, '').replace(QUOTED_PATHS, '$1').replace(PATH_AT_END, '').replaceAll(REQUEST, ' ');
  return REASONS.find(([pattern]) => pattern.test(cause))?.[1] ?? NOT_KNOWN;
};

// `collect` asks one time more for a source that a set-up did not get. This is the start of the name of its row when that brought nothing.
export const LAST_TRY = 'the first copy of ';
const BEFORE_REASON = /(?:exit code \d+: )?(?:failed at [^:]+: )?/;
const ASK_AGAIN = 'Ask for it again.';
// The reasons that speak of a later run, and the ones that need other words before the source is asked for again.
const LAST_WORDS: ReadonlyMap<string, string> = new Map([
  [NOT_KNOWN, `Ask Marcel could not copy it. ${ASK_AGAIN}`],
  [NO_PART, `${NO_PART} Ask for it again and say which parts.`],
  [DAMAGED, `the record of its copy was damaged. ${ASK_AGAIN}`],
  [NOT_WRITTEN, 'Ask Marcel could not write to your disk. Close the programs that use your copy, then ask for it again.'],
  [GONE, 'Microsoft does not find it any more. It was perhaps moved or deleted. Look where it is now, then ask for it again.'],
]);

// Why the last try brought nothing. Nobody asks for this source again, so no words may say that Ask Marcel does.
export const lastTryReason = (raw: string): string => {
  const why = plainReason(raw.replace(BEFORE_REASON, ''));
  const last = LAST_WORDS.get(why);
  if (last !== undefined) return last;
  if (why.endsWith(AGAIN)) return `${why.slice(0, -AGAIN.length)}${ASK_AGAIN}`;
  return /(?:ask for it|run it|choose your sources) again/i.test(why) ? why : `${why} Then ask for it again.`;
};

// The words of `plainReason`, for a source with its name. `part`: one chat, or one channel, of it.
export const reasonFor = ({ kind, part }: { readonly kind: string; readonly part?: string }, raw: string): string => {
  const why = plainReason(raw);
  const isOwn = OWN_KINDS.has(kind) || (kind === 'chats' && part === undefined);
  return isOwn && why.startsWith(REFUSED) ? `${REFUSED} ${SWITCHED_OFF} ${AGAIN}` : why;
};
