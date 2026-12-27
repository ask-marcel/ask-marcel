import type { AskedFlags } from './asked-source.ts';
import { askedSourcesOf } from './asked-source.ts';
import type { CommandStart } from './shell-line.ts';
import { shellLine, shownLine } from './shell-line.ts';
import type { StoreSync, SyncWindow } from './store-sync.ts';
import { windowFlags } from './store-sync.ts';
import type { Told } from './told.ts';
import { asClosed, asShown, isDue, toldIn } from './told.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// The sync tool before 0.4.0 could leave out a place without a word, and nothing on the disk names it. To read the lists again also
// brings back what the owner deleted from the copy, so the owner decides: `.marcel/old-lists.json` keeps the question until a run
// that told it closed. `stops`: only a set-up that stopped at a refused source lost what came after it. For the others a list that
// Microsoft gave in part was taken as whole, also in a set-up that ended well. The copy itself keeps the choice of every chat and
// every To Do list, so each update takes those.
const KINDS: ReadonlyMap<string, { readonly folder: string; readonly words: string; readonly stops?: true }> = new Map([
  ['--sites', { folder: 'SharePoint sites', words: 'SharePoint sites' }],
  ['--loop', { folder: 'Loop workspaces', words: 'Loop workspaces' }],
  ['--lists', { folder: 'SharePoint lists', words: 'SharePoint lists' }],
  ['--notebooks', { folder: 'OneNote', words: 'OneNote notebooks' }],
  ['--plans', { folder: 'Planner', words: 'Planner plans' }],
  ['--teams', { folder: 'Teams', words: 'Teams', stops: true }],
  ['--groups', { folder: 'Group inboxes', words: 'group inboxes', stops: true }],
]);

// `kinds`: the flags of the kinds that can lack a place. `about`: the start of the last set-up that left them so.
export type OldLists = Told & { readonly kinds: ReadonlyArray<string>; readonly about: string | null };

const wholeKindsOf = (flags: AskedFlags): ReadonlyArray<string> =>
  askedSourcesOf(flags)
    .filter(({ isAll }) => isAll === true)
    .flatMap((one) => one.flags.filter((flag) => KINDS.has(flag)));

export const NO_OLD_LISTS: OldLists = { kinds: [], about: null, shownIn: null, closed: false };

// Of the last set-up of an older version. The set-ups before it have no record, only the places that they made (`earlier`): perhaps
// one of them took every place, so such a kind counts too. A kind with no folder is asked for by itself (`holesOf`).
export const oldListsOf = ({ startedAt, sources, earlier, end }: Pick<StoreSync, 'startedAt' | 'sources' | 'earlier' | 'end'>, folders: ReadonlySet<string>): OldLists => {
  const asked = new Set(wholeKindsOf(sources));
  const before = new Set((earlier?.sources ?? []).map((place) => place.split('/', 1)[0]));
  const canLack = (flag: string, folder: string, stops: boolean): boolean => (asked.has(flag) ? !stops || end?.ok !== true : before.has(folder));
  const kinds = [...KINDS].filter(([flag, { folder, stops }]) => folders.has(folder) && canLack(flag, folder, stops === true)).map(([flag]) => flag);
  return { ...NO_OLD_LISTS, kinds, about: startedAt };
};

export const parseOldLists = (text: string): OldLists => {
  const fields = jsonFieldsOf(text);
  const kinds = Array.isArray(fields.kinds) ? fields.kinds.filter((kind) => typeof kind === 'string' && KINDS.has(kind)) : [];
  return { kinds, about: typeof fields.about === 'string' ? fields.about : null, ...toldIn(fields) };
};
export const oldListsText = (lists: OldLists): string => `${JSON.stringify(lists)}\n`;

// The sync tool of now read the list of these kinds: they are whole, or its own list names what is missing.
export const withoutRead = (lists: OldLists, flags: AskedFlags): OldLists => {
  const read = new Set(wholeKindsOf(flags));
  return { ...lists, kinds: lists.kinds.filter((kind) => !read.has(kind)) };
};

// After a set-up: `read` are the flags of its runs that got to their end, `stopped` those of the runs that stopped. The owner said yes
// to a kind that stopped, and nobody knows how far it came, so the question comes back. When the run that asked is closed, a
// kind that no set-up asked for got a no, and a no stays a no. Before that, nobody knows if the owner heard the question, so each kind
// comes back. `pending`: the record of a scheduled run, whose question the owner did not hear yet.
export type SetUpEnd = { readonly startedAt: string; readonly read: AskedFlags; readonly stopped: AskedFlags };
export const afterSetUp = (lists: OldLists, { startedAt, read, stopped }: SetUpEnd, pending: string): OldLists => {
  const left = withoutRead(lists, read);
  const refused = withoutRead(left, stopped).kinds;
  if (refused.length === left.kinds.length) return left;
  const isAnswered = left.closed && !isDue(left, startedAt, pending);
  return { ...NO_OLD_LISTS, kinds: isAnswered ? left.kinds.filter((kind) => !refused.includes(kind)) : left.kinds, about: startedAt };
};

// Without the kinds that a later set-up with no end asks for: it runs now, on the yes of the owner, or a crash stopped it, and then the
// next `collect` asks for its sources again. They stay in the file until a set-up read them.
export const notAskedNow = (lists: OldLists, record: StoreSync | undefined): OldLists =>
  record === undefined || record.end !== null || record.startedAt === lists.about ? lists : withoutRead(lists, record.sources);

export const isToTell = (lists: OldLists, startedAt: string, pending: string): boolean => lists.kinds.length > 0 && isDue(lists, startedAt, pending);
export const shownLists = (lists: OldLists, startedAt: string, pending: string): OldLists => asShown(lists, startedAt, pending);
export const closedLists = (lists: OldLists, startedAt: string): OldLists => asClosed(lists, startedAt);

// `start`: how the program starts a set-up of this workspace. `window`: the first day of the copy, which stays as it is.
const commandOf = ({ words, shell }: CommandStart, window: SyncWindow, kinds: ReadonlyArray<string>): string =>
  shownLine(shellLine([...words, ...windowFlags(window), ...kinds.flatMap((kind) => [kind, 'all']), '--background'], shell), shell);

const namesOf = (kinds: ReadonlyArray<string>): string => kinds.map((kind) => KINDS.get(kind)?.words ?? kind).join(', ');

const WHY = 'An older version made this copy. When Microsoft refused something at that time, it could leave out places, and nobody was told.';
const EFFECT =
  'It takes every place of these kinds: also a whole place that you deleted from the copy, a new one, and one that you did not choose. A part that you deleted inside a place, for example one channel of a team, does not come back.';

export type Question = { readonly names: string; readonly command: string };
export const questionOf = ({ kinds }: OldLists, start: CommandStart, window: SyncWindow): Question => ({
  names: namesOf(kinds),
  command: commandOf(start, window, kinds),
});

export const oldListsLine = ({ names, command }: Question): string =>
  `- **Can be missing in your copy: some ${names}.** ${WHY} To read the lists again and copy what is missing, say yes, or run ${command}. ${EFFECT} Without your yes, nothing is copied.`;

export const withOldLists = (digest: string, { names, command }: Question): string => {
  const [title = '', ...rest] = digest.split('\n');
  const lines = [`- Can be missing in the copy: some ${names}. ${WHY}`, `- The command that reads the lists again and copies what is missing: ${command}`, `- ${EFFECT}`];
  const ask =
    'Tell the owner this in plain words, then ask one choice question: "Read these lists again?" Options: "No, keep the copy as it is", "Yes, read them again". Run the command only on a yes. When the owner wants only some of the kinds, leave out the flags of the others. In phase 1, write the question in `questions.md` and start nothing.';
  const plan = 'Do not stop this run as one with nothing new: make the plan.';
  return [title, '', '## Ask the owner: places that an older version can have left out', '', ...lines, '', ask, '', plan, '', ...rest.slice(1)].join('\n');
};
