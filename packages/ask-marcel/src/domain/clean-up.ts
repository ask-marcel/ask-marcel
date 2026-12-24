import type { FolderRule } from './folder-rules.ts';
import { inboxFoldersOf, isInboxFolder, isMoveTarget } from './folder-rules.ts';
import type { InboxList } from './inbox-list.ts';
import type { Result } from './result.ts';
import { err, ok } from './result.ts';

// The mail clean-up of a run as threads, not as counts: the moves out of the Inbox, the groups of Inbox threads that
// stay with their reason, and the moves out of the other folders. Each thread has the name that the Inbox list of
// `changes` (`inbox.json`) gives it. The code calculates each count from this list, so no count can be there with no thread.

// `rule`: the move rule of `folder-rules.md` that the move matches, or null.
export type MoveChoice = { readonly thread: string; readonly folder: string; readonly rule: string | null; readonly summary: string };
export type OtherMove = MoveChoice & { readonly from: string };
export type StayGroup = { readonly reason: string; readonly threads: ReadonlyArray<string> };
export type CleanUp = { readonly moves: ReadonlyArray<MoveChoice>; readonly stay: ReadonlyArray<StayGroup>; readonly otherMoves: ReadonlyArray<OtherMove> };

// The counts that the plan shows.
export type CleanUpCounts = {
  readonly inbox: number;
  readonly moves: ReadonlyArray<{ readonly folder: string; readonly count: number }>;
  readonly stay: ReadonlyArray<{ readonly reason: string; readonly count: number }>;
  readonly otherMoves: ReadonlyArray<{ readonly from: string; readonly folder: string; readonly count: number }>;
};

// What `plan` knows about the clean-up of the agent.
export type CleanUpState =
  | { readonly kind: 'ok'; readonly atCollect: number }
  | { readonly kind: 'missing' }
  | { readonly kind: 'no-mail'; readonly leftOut: number }
  | { readonly kind: 'not-checked'; readonly why: string };

type Fields = Readonly<Record<string, unknown>>;

const fieldsOf = (value: unknown): Fields | undefined => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Fields) : undefined);
const isName = (value: unknown): boolean => typeof value === 'string' && value.trim() !== '';
const isListOf = (value: unknown, check: (fields: Fields) => boolean): boolean => value === undefined || (Array.isArray(value) && value.every((one) => check(fieldsOf(one) ?? {})));

const isMove = (one: Fields): boolean =>
  isName(one['thread']) && isName(one['folder']) && isName(one['summary']) && (one['rule'] === undefined || one['rule'] === null || isName(one['rule']));
const isStay = (one: Fields): boolean =>
  typeof one['reason'] === 'string' && Array.isArray(one['threads']) && one['threads'].length > 0 && one['threads'].every((thread) => isName(thread));

// The form of the field `cleanUp` of the text file. A missing list is empty. The old form had counts and `inbox`: it is
// refused, so that an old skill text never gives a clean-up with no thread. The reasons are checked later.
export const isCleanUpForm = (value: unknown): boolean => {
  const fields = fieldsOf(value);
  if (fields === undefined || fields['inbox'] !== undefined) return false;
  return isListOf(fields['moves'], isMove) && isListOf(fields['stay'], isStay) && isListOf(fields['otherMoves'], (one) => isMove(one) && isName(one['from']));
};

const moveFrom = (one: Fields): MoveChoice => ({
  thread: one['thread'] as string,
  folder: one['folder'] as string,
  rule: (one['rule'] ?? null) as string | null,
  summary: one['summary'] as string,
});

// The clean-up of a field that passed `isCleanUpForm`, with each list, and only the fields that the code reads.
export const cleanUpOf = (value: unknown): CleanUp => {
  const fields = fieldsOf(value) ?? {};
  const listOf = (name: string): ReadonlyArray<Fields> => (Array.isArray(fields[name]) ? (fields[name] as ReadonlyArray<Fields>) : []);
  return {
    moves: listOf('moves').map((one) => moveFrom(one)),
    stay: listOf('stay').map((one) => ({ reason: one['reason'] as string, threads: one['threads'] as ReadonlyArray<string> })),
    otherMoves: listOf('otherMoves').map((one) => ({ ...moveFrom(one), from: one['from'] as string })),
  };
};

// Two spellings of one folder differ only by case and by the spaces around the name.
const folderKey = (folder: string): string => folder.trim().toLowerCase();

// One entry for each key, in the order of its first value, with the count of its values.
const countBy = <T>(values: ReadonlyArray<T>, keyOf: (value: T) => string): ReadonlyArray<{ readonly first: T; readonly count: number }> => {
  const groups = new Map<string, { readonly first: T; readonly count: number }>();
  for (const value of values) {
    const known = groups.get(keyOf(value));
    groups.set(keyOf(value), { first: known?.first ?? value, count: (known?.count ?? 0) + 1 });
  }
  return groups.values().toArray();
};

export const cleanUpCounts = (cleanUp: CleanUp): CleanUpCounts => {
  const stay = cleanUp.stay.map((group) => ({ reason: group.reason, count: group.threads.length }));
  return {
    inbox: cleanUp.moves.length + stay.reduce((sum, group) => sum + group.count, 0),
    moves: countBy(cleanUp.moves, (move) => folderKey(move.folder)).map(({ first, count }) => ({ folder: first.folder, count })),
    stay,
    otherMoves: countBy(cleanUp.otherMoves, (move) => JSON.stringify([folderKey(move.from), folderKey(move.folder)])).map(({ first, count }) => ({
      from: first.from,
      folder: first.folder,
      count,
    })),
  };
};

// "No move rule (yet)" is not a reason: a sure move needs no rule (`writes.md`, section 8).
const NO_RULE = /\bno\s+(move\s+)?rules?\b/i;
const isReason = (reason: string): boolean => reason.trim() !== '' && !NO_RULE.test(reason);

const inboxThreadsOf = (cleanUp: CleanUp): ReadonlyArray<string> => [...cleanUp.moves.map((move) => move.thread), ...cleanUp.stay.flatMap((group) => group.threads)];

const firstTwice = (keys: ReadonlyArray<string>): number => keys.findIndex((key, at) => keys.indexOf(key) !== at);

// A thread that is in two groups. A thread of the Inbox can also have mails in other folders: each folder is a place of its own.
const threadInTwoGroups = (cleanUp: CleanUp): string | undefined => {
  const inbox = inboxThreadsOf(cleanUp);
  const other = cleanUp.otherMoves.map((move) => JSON.stringify([move.thread, folderKey(move.from)]));
  return inbox[firstTwice(inbox)] ?? cleanUp.otherMoves[firstTwice(other)]?.thread;
};

// What is wrong with or without an Inbox list: a move with a wrong target must never be in the move list.
const problemOf = (cleanUp: CleanUp, rules: ReadonlyArray<FolderRule>): string | undefined => {
  const twice = threadInTwoGroups(cleanUp);
  if (twice !== undefined) return `${twice} is in two groups`;
  const inbox = inboxFoldersOf(rules);
  const fromInbox = cleanUp.otherMoves.find((move) => isInboxFolder(inbox, move.from));
  if (fromInbox !== undefined) return `the move of ${fromInbox.thread} is out of the Inbox: put it in moves, or let the thread stay`;
  if (cleanUp.stay.some((group) => !isReason(group.reason))) return 'each group that stays needs a reason. No move rule is not a reason';
  const wrong = [...cleanUp.moves, ...cleanUp.otherMoves].find((move) => !isMoveTarget(rules, move.folder));
  return wrong === undefined ? undefined : `${wrong.folder} is not a folder of folder-rules.md with a role other than inbox`;
};

// Each thread of the Inbox list must be in one group, and no other thread can be there.
const inboxProblemOf = (cleanUp: CleanUp, list: InboxList): string | undefined => {
  const sorted = new Set(inboxThreadsOf(cleanUp));
  const known = new Set(list.threads.map((thread) => thread.note));
  const unknown = sorted.values().find((thread) => !known.has(thread));
  if (unknown !== undefined) return `${unknown} is not an Inbox thread of the collect`;
  const forgotten = known
    .values()
    .filter((thread) => !sorted.has(thread))
    .toArray();
  return forgotten.length === 0 ? undefined : `${forgotten.length} Inbox threads are in no group: ${forgotten.join(', ')}`;
};

const refuse = (problem: string): Result<never, { readonly message: string }> => err({ message: `cleanUp: ${problem}` });

// A wrong clean-up refuses the text file. With no clean-up, or with no Inbox list to check it, the plan is written and says so.
export const checkCleanUp = (cleanUp: CleanUp | null, list: InboxList | undefined, rules: ReadonlyArray<FolderRule>): Result<CleanUpState, { readonly message: string }> => {
  if (cleanUp === null) return ok({ kind: 'missing' });
  const problem = problemOf(cleanUp, rules);
  if (problem !== undefined) return refuse(problem);
  if (list === undefined) return ok({ kind: 'not-checked', why: 'no Inbox list of changes' });
  if (list.folders.length === 0) return ok({ kind: 'not-checked', why: 'no Inbox folder in folder-rules.md' });
  const inboxProblem = inboxProblemOf(cleanUp, list);
  return inboxProblem === undefined ? ok({ kind: 'ok', atCollect: list.threads.length }) : refuse(inboxProblem);
};

const NO_MAIL = 'none: the copy has no mail';

// The word that `plan` prints for the agent.
export const cleanUpStatus = (state: CleanUpState): string => {
  if (state.kind === 'not-checked') return `not checked: ${state.why}`;
  if (state.kind === 'no-mail') return state.leftOut === 0 ? NO_MAIL : `${NO_MAIL}. Mail moves left out: ${state.leftOut}. Give no \`cleanUp\``;
  return state.kind;
};
