import type { Awaited } from './first-copy.ts';
import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// The sources that `store-setup` asked the sync tool for, one by one, as the flags of the command line.
export type AskedFlags = ReadonlyArray<string>;

// `folder`: the folder that a copy makes in the store, when the flag alone tells it. `isAll`: the folder can also come from
// one single source of the kind, so it does not prove that each one is there. `kind` and `name`: the words of the list of the
// sync tool (its `chosen-entries.ts`). `since`: when the first set-up asked for it. Not there: the program does not know.
// `reason`: the raw text of the failure of this source, or not there when the last set-up did not say one.
export type AskedSource = {
  readonly flags: AskedFlags;
  readonly folder?: string;
  readonly isAll?: true;
  readonly kind: string;
  readonly name: string;
  readonly since?: string;
  readonly reason?: string;
};

const one = (flag: string, folder: string, kind: string, name: string): AskedSource => ({ flags: [flag], folder, kind, name });
const all = (flag: string, folder: string, kind: string, name: string): AskedSource => ({ flags: [flag, 'all'], isAll: true, folder, kind, name });
const KNOWN: ReadonlyArray<AskedSource> = [
  one('--mailbox', 'Mailbox', 'mailbox', 'Mailbox'),
  one('--calendar', 'Calendar', 'calendar', 'Calendar'),
  all('--todo-lists', 'To Do', 'todo', 'every To Do list'),
  all('--chats', 'Chats', 'chats', 'Chats'),
  all('--teams', 'Teams', 'team', 'every team'),
  all('--groups', 'Group inboxes', 'group', 'every group inbox'),
  one('--onedrive', 'OneDrive', 'site', 'your OneDrive'),
  all('--sites', 'SharePoint sites', 'site', 'every site'),
  all('--loop', 'Loop workspaces', 'site', 'every Loop workspace'),
  all('--notebooks', 'OneNote', 'notebook', 'every notebook'),
  all('--lists', 'SharePoint lists', 'lists', 'the lists of every site'),
  all('--plans', 'Planner', 'plan', 'every plan'),
];

// A flag that names one source. The folder of that source is not sure, and an id is no word for the owner.
type Named = { readonly kind: string; readonly nameOf: (value: string) => string };
const byName = (kind: string): Named => ({ kind, nameOf: (value) => value });
const byId = (kind: string, name: string): Named => ({ kind, nameOf: () => name });
const NAMED: ReadonlyMap<string, Named> = new Map(
  Object.entries({
    '--team': byName('team'),
    '--todo-list': byName('todo'),
    '--notebook': byName('notebook'),
    '--plan': byName('plan'),
    '--lists': byName('lists'),
    '--site-url': byName('site'),
    '--site-id': byId('site', 'one SharePoint site'),
    '--group-id': byId('group', 'one group inbox'),
    '--chat': byId('chats', 'one chat'),
  })
);

const sameFlags = (left: AskedFlags, right: AskedFlags): boolean => JSON.stringify(left) === JSON.stringify(right);

const sourceOf = (flags: AskedFlags): ReadonlyArray<AskedSource> => {
  const known = KNOWN.find((source) => sameFlags(source.flags, flags));
  if (known !== undefined) return [known];
  const [named, value] = [NAMED.get(flags[0] ?? ''), flags.at(1)];
  return named === undefined || value === undefined ? [] : [{ flags, kind: named.kind, name: named.nameOf(value) }];
};

// Each flag of a line with its value.
const partsOf = (flags: AskedFlags): ReadonlyArray<AskedFlags> => {
  const starts = flags
    .keys()
    .filter((at) => flags[at]?.startsWith('--'))
    .toArray();
  return starts.map((at, index) => flags.slice(at, starts[index + 1]));
};

// Each source of a line of flags: `--mailbox --team Sales` are two. `--people` is none: the people of the company are no part
// of a first copy, and nobody waits for them.
export const askedSourcesOf = (flags: AskedFlags, since?: string): ReadonlyArray<AskedSource> =>
  partsOf(flags)
    .flatMap((part) => sourceOf(part))
    .map((source) => ({ ...source, ...(since !== undefined && { since }) }));

const isNamed = (part: AskedFlags): boolean => sourceOf(part).some((source) => hasOwnName(source));

// The runs of a set-up: one with all the flags that have no name, and then one for each name. The sync tool takes one name of a kind
// in a run, and it stops at a wrong one, which then holds nothing else. The same name twice is one.
export const setupRoundsOf = (flags: AskedFlags): readonly [AskedFlags, ...ReadonlyArray<AskedFlags>] => {
  const all = partsOf(flags);
  const parts = all.filter((part, at) => all.findIndex((other) => sameFlags(other, part)) === at);
  const known = parts.filter((part) => !isNamed(part)).flat();
  const [first = [], ...further] = [known, ...parts.filter((part) => isNamed(part))].filter((round) => round.length > 0);
  return [first, ...further];
};

export const withAsked = (waiting: ReadonlyArray<AskedSource>, asked: ReadonlyArray<AskedSource>): ReadonlyArray<AskedSource> => [
  ...waiting,
  ...asked.filter((source) => waiting.every(({ flags }) => !sameFlags(flags, source.flags))),
];
export const withoutAsked = (waiting: ReadonlyArray<AskedSource>, gone: ReadonlyArray<AskedSource>): ReadonlyArray<AskedSource> =>
  waiting.filter((source) => gone.every(({ flags }) => !sameFlags(flags, source.flags)));

export const flagsOf = (sources: ReadonlyArray<AskedSource>): AskedFlags => sources.flatMap(({ flags }) => flags);
// A run of the sync tool that failed (`failure`: its last line), or that said nothing of a source.
export type HeardRun = { readonly flags: AskedFlags; readonly failure?: string };

// The sources with what the last run says of each one: its failure is about a source that it asked for alone. Of more than one it says
// nothing. A source that no run asked for stays as it is.
export const withHeard = (sources: ReadonlyArray<AskedSource>, runs: ReadonlyArray<HeardRun>): ReadonlyArray<AskedSource> =>
  sources.map((source) => {
    const run = runs.find(({ flags }) => partsOf(flags).some((part) => sameFlags(part, source.flags)));
    if (run === undefined) return source;
    const { flags, failure = '' } = run;
    return { ...source, reason: partsOf(flags).length === 1 ? failure : '' };
  });

// The runs that ask for them again. A source with a name of its own has a run of its own: the sync tool stops at a name that it does not
// find, and it takes such a flag one time in a run.
export const roundsOf = (sources: ReadonlyArray<AskedSource>): ReadonlyArray<AskedFlags> => {
  const [known, named] = [sources.filter((source) => !hasOwnName(source)), sources.filter((source) => hasOwnName(source))];
  return [flagsOf(known), ...named.map(({ flags }) => flags)].filter((flags) => flags.length > 0);
};
export const hasOwnName = ({ folder }: AskedSource): boolean => folder === undefined;

// `names`: the names of the places that the owner said yes to, by the value of their flag. The command has their id, which is no word for him.
type PlaceNames = ReadonlyMap<string, string>;
export const asNamed = (source: AskedSource, names: PlaceNames): AskedSource => ({ ...source, name: names.get(source.flags[1] ?? '') ?? source.name });
// The same for a source of the list of the sync tool, which has the id as its name until Microsoft gave the real one.
export const awaitedAsNamed = (awaited: Awaited, names: PlaceNames): Awaited => {
  const name = names.get(awaited.source);
  return name === undefined ? awaited : { ...awaited, source: name, name: `${name}${awaited.name.slice(awaited.source.length)}` };
};

export const asAwaited = ({ kind, name, isAll, since, reason = '' }: AskedSource): Awaited => ({
  kind,
  name,
  reason,
  source: name,
  ...(since !== undefined && { since }),
  ...(isAll === true && { isList: true }),
});

// What the first start of the skill always asked for.
const FIRST = askedSourcesOf(['--mailbox', '--calendar', '--todo-lists', 'all', '--chats', 'all']);

// The sources that `store-setup` asked an older sync tool for and that have no folder. That tool stopped at the first
// refusal and kept no list. `isFirst`: the record is the one of the first set-up. A later one replaced it, and then the
// first set-up asked for the same sources as each first start. Then nothing says on which day a source was asked for first.
type SetUp = { readonly sources: AskedFlags; readonly startedAt: string; readonly isFirst: boolean };
export const holesOf = ({ sources: asked, startedAt, isFirst }: SetUp, folders: ReadonlySet<string>): ReadonlyArray<AskedSource> => {
  const sources = withAsked(askedSourcesOf(asked), isFirst ? [] : FIRST);
  const holes = KNOWN.filter(({ flags, folder }) => sources.some((source) => sameFlags(source.flags, flags)) && (folder === undefined || !folders.has(folder)));
  return isFirst ? holes.map((source) => ({ ...source, since: startedAt })) : holes;
};

// Does the list of the sync tool (`text`) name the source? A source that one flag names is there with that name or that id.
export const isInList = (text: string, { flags, kind, name }: AskedSource): boolean => {
  const { sources, asked } = jsonFieldsOf(text);
  const value = flags.slice(1).filter((word) => word !== 'all');
  const names: ReadonlySet<unknown> = new Set([name, ...value, ...value.map((id) => `Chats (${id})`)]);
  const isIt = (entry: unknown): boolean => {
    const { kind: ofKind, name: ofName, id, ask } = new Object(entry) as Readonly<Record<string, unknown>>;
    return ofKind === kind && [ofName, id, ...Object.values(new Object(ask))].some((word) => names.has(word));
  };
  return [sources, asked].some((list) => Array.isArray(list) && list.some((entry: unknown) => isIt(entry)));
};

// `.marcel/first-copy.json`: the sources that a set-up asked for, as long as the program does not know that the sync tool took
// them. `settled`: the start of the last set-up that this file knows the end of. `since` and `why`: the time and the failure of each
// source, by its flags.
// A file that is damaged is no such file.
export type Waiting = { readonly sources: ReadonlyArray<AskedSource>; readonly settled: string };

const wordOf = (words: unknown, flags: AskedFlags): unknown => (new Object(words) as Readonly<Record<string, unknown>>)[flags.join(' ')];
export const parseWaiting = (text: string): Waiting | undefined => {
  const { waiting, settled, since, why } = jsonFieldsOf(text);
  if (typeof settled !== 'string' || !Array.isArray(waiting)) return undefined;
  const sourcesIn = (flags: AskedFlags): ReadonlyArray<AskedSource> => {
    const [time, reason] = [wordOf(since, flags), wordOf(why, flags)];
    return askedSourcesOf(flags, isTime(time) ? time : undefined).map((source) => (typeof reason === 'string' ? { ...source, reason } : source));
  };
  const sources = waiting.flatMap((flags: unknown) => (Array.isArray(flags) && flags.every((flag) => typeof flag === 'string') ? sourcesIn(flags) : []));
  return { sources, settled };
};
export const waitingText = ({ sources, settled }: Waiting): string => {
  const wordsOf = (key: 'since' | 'reason'): Readonly<Record<string, unknown>> =>
    Object.fromEntries(sources.flatMap((source) => ((source[key] ?? '') === '' ? [] : [[source.flags.join(' '), source[key]]])));
  const [since, why] = [wordsOf('since'), wordsOf('reason')];
  const words = { ...(Object.keys(since).length > 0 && { since }), ...(Object.keys(why).length > 0 && { why }) };
  return `${JSON.stringify({ waiting: sources.map(({ flags }) => flags), settled, ...words })}\n`;
};
