import type { HeldPlaces } from './held-places.ts';
import { placeKey, sameAddress } from './held-places.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { withoutLinks } from './utilities/markdown-text.ts';
import { plainText } from './utilities/plain-text.ts';

// The places of Microsoft 365 that are new for the owner and not in the store. The sync tool finds them and copies nothing:
// `<store>/.new-sources.json` (its `docs/new-sources-file.md`). The answers of the owner are here, in `.marcel/new-places.json`.
export const FOUND_FILE = '.new-sources.json';
export const ANSWERS_FILE = 'new-places.json';
const VERSION = 1;

type Above = { readonly kind: string; readonly id: string; readonly name: string };
type Found = {
  readonly kind: string;
  readonly id: string;
  readonly name: string;
  readonly above?: Above;
  readonly address?: string;
  readonly flags: ReadonlyArray<string>;
};

// `notCopied`: how many places the first look found outside the store. None of them is new.
// `joined`: the new channels and libraries of a place that the store has. An update copies them, and nobody asks.
export type FoundPlaces = { readonly firstLookAt: string; readonly notCopied: number; readonly found: ReadonlyArray<Found>; readonly joined: ReadonlyArray<Found> };

export type Answer = 'yes' | 'no';
// `firstLookTold`: the first look that the owner heard about. The answers are by the kind and the id of Microsoft (`team:<id>`), so a new
// name changes nothing, and a team that Microsoft makes from a group is another place with the same id.
// `names`: the names of the places that he said yes to, by the words of the command that copies them.
// `told`: the sites and the parts that he heard about. Nobody asks about them, so one time is enough.
// `inPlan`: the joined parts that a plan named, each with the day of that plan.
export type Answers = {
  readonly firstLookTold: string;
  readonly answers: ReadonlyMap<string, Answer>;
  readonly told: ReadonlySet<string>;
  readonly inPlan: ReadonlyMap<string, string>;
  readonly names: ReadonlyMap<string, string>;
};

// A place to ask about. `with`: what comes with it, in words. `keys`: the place and what came into its question. `names`: as in `Answers`.
export type Place = {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly with: ReadonlyArray<string>;
  readonly keys: ReadonlyArray<string>;
  readonly names: ReadonlyArray<readonly [string, string]>;
  readonly flags: ReadonlyArray<string>;
};

export type OpenPlaces = {
  readonly ask: ReadonlyArray<Place>;
  // A site with no team can be one of the whole company that the owner never used: he hears the number, and nobody asks. The same for a
  // new part of a place that the store has.
  readonly sites: ReadonlyArray<Place>;
  readonly parts: ReadonlyArray<Pick<Place, 'id' | 'name'>>;
};

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Record<string, unknown>;
const listOf = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);

// Other people write the names: `plainText` takes out what could change the text that the owner reads.
const LONGEST_NAME = 80;

// The file comes from a tool that reads Microsoft, and its words start a program: only these flags, each with its value.
const FLAGS: ReadonlySet<unknown> = new Set(['--team', '--group-id', '--site-url', '--site-id', '--plan', '--notebook']);
const flagsIn = (copy: unknown): ReadonlyArray<string> => {
  const words = listOf(copy);
  const isGood = words.length % 2 === 0 && words.every((word, at) => (at % 2 === 0 ? FLAGS.has(word) : typeof word === 'string' && word !== '' && !word.startsWith('-')));
  return isGood ? words.map(String) : [];
};

const foundIn = (value: unknown): ReadonlyArray<Found> => {
  const { kind, id, name, parent, siteUrl, copy } = fieldsOf(value);
  if (typeof kind !== 'string' || typeof id !== 'string' || typeof name !== 'string') return [];
  const { kind: aboveKind, id: aboveId, name: aboveName } = fieldsOf(parent);
  const above =
    typeof aboveKind === 'string' && typeof aboveId === 'string'
      ? { above: { kind: aboveKind, id: aboveId, name: typeof aboveName === 'string' ? plainText(aboveName, LONGEST_NAME) : '' } }
      : {};
  return [{ kind, id, name: plainText(name, LONGEST_NAME), ...above, ...(typeof siteUrl === 'string' && { address: siteUrl }), flags: flagsIn(copy) }];
};

const SITE_OF_TEAM = '--site-url';
const isTeam = (kind: string): boolean => kind === 'team' || kind === 'group';
const filesOf = (id: string): string => `${id}/files`;

// Microsoft can make the site with the files of a team days after the team. The owner answered on the team then, so the files are a
// question of their own, under an id of their own. A "no" to the team holds for them too.
const withLateFiles = (source: Found): Found => {
  const { kind, id, name, flags } = source;
  const isLate = isTeam(kind) && flags.length === 2 && flags[0] === SITE_OF_TEAM;
  return isLate ? { ...source, id: filesOf(id), above: { kind, id, name } } : source;
};

// Undefined: no look yet, or a file of a later version, which this program must not guess at.
export const parseFound = (text: string): FoundPlaces | undefined => {
  const { version, firstLook, new: entries, joined } = jsonFieldsOf(text);
  if (version !== VERSION) return undefined;
  const { at, notCopied } = fieldsOf(firstLook);
  return {
    firstLookAt: typeof at === 'string' ? at : '',
    notCopied: typeof notCopied === 'number' ? notCopied : 0,
    found: listOf(entries).flatMap((entry) => foundIn(entry)),
    joined: listOf(joined).flatMap((entry) => foundIn(entry)),
  };
};

// A file with no list of answers is a damaged one: a backup must not put it in the place of a good one.
export const isWholeAnswers = (text: string): boolean => {
  const { version, answers } = jsonFieldsOf(text);
  return version === VERSION && typeof answers === 'object' && answers !== null && !Array.isArray(answers);
};

const textsIn = (value: unknown): ReadonlyArray<readonly [string, string]> =>
  Object.entries(fieldsOf(value)).flatMap(([key, text]) => (typeof text === 'string' ? [[key, text] as const] : []));

// An answer of an older form has the id with no kind. Its no holds for each kind. Its yes says nothing: what came is in the copy, and
// the rest is asked again.
const HAS_KIND = /^(?:team|group|plan|notebook|site):/;

export const parseAnswers = (text: string): Answers => {
  const { firstLookTold, answers, told, inPlan, names } = jsonFieldsOf(text);
  const known = Object.entries(fieldsOf(answers)).flatMap(([key, value]) => (value === 'no' || (value === 'yes' && HAS_KIND.test(key)) ? [[key, value] as const] : []));
  return {
    firstLookTold: typeof firstLookTold === 'string' ? firstLookTold : '',
    answers: new Map(known),
    told: new Set(listOf(told).filter((id) => typeof id === 'string')),
    inPlan: new Map(textsIn(inPlan)),
    names: new Map(textsIn(names)),
  };
};

export const answersText = ({ firstLookTold, answers, told, inPlan, names }: Answers): string => {
  const more = { ...(inPlan.size > 0 && { inPlan: Object.fromEntries(inPlan) }), ...(names.size > 0 && { names: Object.fromEntries(names) }) };
  return `${JSON.stringify({ version: VERSION, firstLookTold, answers: Object.fromEntries(answers), told: [...told], ...more }, undefined, 2)}\n`;
};

// After a restore: the answers of the backup and the ones that are here now. The one that is here now is newer, so it wins.
export const answersTogether = (old: Answers, present: Answers): Answers => ({
  firstLookTold: present.firstLookTold === '' ? old.firstLookTold : present.firstLookTold,
  answers: new Map([...old.answers, ...present.answers]),
  told: old.told.union(present.told),
  inPlan: new Map([...old.inPlan, ...present.inPlan]),
  names: new Map([...old.names, ...present.names]),
});

// A kind that the owner left out of the store is no news for him. A team and a group are one choice at the set-up, so one of them is enough.
const CHOICE_OF: ReadonlyMap<string, ReadonlyArray<string>> = new Map([
  ['team', ['team', 'group']],
  ['group', ['team', 'group']],
  ['plan', ['plan']],
  ['notebook', ['notebook']],
  ['site', ['site']],
]);
const WORD_OF: ReadonlyMap<string, string> = new Map([
  ['plan', 'the plan'],
  ['notebook', 'the notebook'],
  ['library', 'the library'],
  ['channel', 'the channel'],
]);
const wordsOf = ({ kind, name }: Found): string => `${WORD_OF.get(kind) ?? kind} ${name}`;
const isPart = ({ kind, above }: Found): boolean => kind === 'channel' || kind === 'library' || (kind === 'notebook' && above !== undefined);

// The name for each value of the flags: an id or an address is no word for the owner.
const namesOf = ({ kind, name, flags }: Found): ReadonlyArray<readonly [string, string]> =>
  flags.flatMap((value, at) => (at % 2 === 0 ? [] : [[value, isTeam(kind) && flags[at - 1] === SITE_OF_TEAM ? `the files of ${name}` : name] as const]));

// The files of a team are in the question on it. So its answer is also the one on them.
const keysOf = ({ kind, id, flags }: Found): ReadonlyArray<string> => [
  placeKey(kind, id),
  ...(isTeam(kind) && flags.length > 2 && flags.includes(SITE_OF_TEAM) ? [placeKey(kind, filesOf(id))] : []),
];

const placeOf = (source: Found, inside: ReadonlyArray<Found>): Place => ({
  id: source.id,
  kind: source.kind,
  name: source.name,
  with: [...(source.kind !== 'site' && source.flags.includes(SITE_OF_TEAM) ? ['its files'] : []), ...inside.map((one) => wordsOf(one))],
  keys: [source, ...inside].flatMap((one) => keysOf(one)),
  names: [source, ...inside].flatMap((one) => namesOf(one)),
  flags: [source, ...inside].flatMap(({ flags }) => flags),
});

// A team that Microsoft made from a group has its id. A no to the one is a no to the other: it is the same place for the owner. A yes is
// only for its own kind, so the posts of the new team are a question.
const answerOn = ({ answers }: Answers, { kind, id }: Pick<Found, 'kind' | 'id'>): Answer | undefined => {
  const own = answers.get(placeKey(kind, id));
  if (own !== undefined || !isTeam(kind)) return own ?? answers.get(id);
  const other = answers.get(placeKey(kind === 'team' ? 'group' : 'team', id));
  return other === 'no' ? 'no' : answers.get(id);
};

// The file of the sync tool is as old as its last look, and the owner can choose a place after it. So each place is compared with the
// copy of now. When only the files of a team are missing, only they stay.
const withoutHeld = (source: Found, held: HeldPlaces, answers: Answers): ReadonlyArray<Found> => {
  const { kind, id, address, flags } = source;
  const isAddressHeld = (value: string): boolean => held.addresses.has(sameAddress(value));
  const isHeld = held.keys.has(placeKey(kind, id)) || (kind === 'site' && address !== undefined && isAddressHeld(address));
  const isFilesNo = answerOn(answers, { kind, id: filesOf(id) }) === 'no';
  const isLeft = (at: number): boolean => (flags[at] === SITE_OF_TEAM ? !isFilesNo && !isAddressHeld(flags[at + 1] ?? '') : !isHeld);
  const left = flags.filter((_, at) => isLeft(at - (at % 2)));
  return left.length === 0 && (isHeld || flags.length > 0) ? [] : [{ ...source, flags: left }];
};

// `kinds`: the kinds of the store. `held`: the places in it, and the ones that it waits for.
export type Copy = { readonly kinds: ReadonlySet<string>; readonly held: HeldPlaces };

// What the owner did not answer yet. A plan of a new team is in the question on that team.
export const openPlaces = ({ found }: FoundPlaces, answers: Answers, { kinds, held }: Copy): OpenPlaces => {
  const isChosen = ({ kind }: Found): boolean => (CHOICE_OF.get(kind) ?? []).some((one) => kinds.has(one));
  const missing = found.flatMap((source) => withoutHeld(source, held, answers)).map((source) => withLateFiles(source));
  const open = missing.filter((source) => answerOn(answers, source) === undefined && (source.above === undefined || answerOn(answers, source.above) !== 'no'));
  const parts = open.filter((source) => isPart(source) && (source.kind !== 'notebook' || isChosen(source)) && found.every(({ id }) => id !== source.above?.id));
  const wanted = open.filter((source) => !isPart(source) && source.flags.length > 0 && isChosen(source));
  const isInside = ({ above }: Found): boolean => wanted.some(({ id }) => id === above?.id);
  const tops = wanted
    .filter((source) => !isInside(source))
    .map((source) =>
      placeOf(
        source,
        wanted.filter(({ above }) => above?.id === source.id)
      )
    );
  return {
    ask: tops.filter(({ kind }) => kind !== 'site'),
    sites: tops.filter(({ kind }) => kind === 'site'),
    parts: parts.map((source) => ({ id: source.id, name: wordsOf(source) })),
  };
};

const MOST_NAMES = 10;

// The line of the plan on the parts that come in by themselves, or none. Each plan of one day has it, so that a second plan of the day
// does not take it away from an owner who did not read the first one. Then it is gone.
export const joinedForDay = ({ joined }: FoundPlaces, answers: Answers, today: string): { readonly lines: ReadonlyArray<string>; readonly after: Answers } => {
  const named = joined.filter(({ id }) => (answers.inPlan.get(id) ?? today) === today);
  if (named.length === 0) return { lines: [], after: answers };
  const names = named.slice(0, MOST_NAMES).map((part) => withoutLinks(`${wordsOf(part)} (${part.above?.name ?? ''})`));
  const more = named.length > MOST_NAMES ? ` and ${named.length - MOST_NAMES} more` : '';
  return {
    lines: [`- New inside places that you copy, so it comes into your copy by itself: ${names.join(', ')}${more}`],
    after: { ...answers, inPlan: new Map([...answers.inPlan, ...named.map(({ id }) => [id, today] as const)]) },
  };
};
