import { jsonFieldsOf } from './utilities/json-fields.ts';
import { plainText } from './utilities/plain-text.ts';

// The places of Microsoft 365 that are new for the owner and not in the store. The sync tool finds them and copies nothing:
// `<store>/.new-sources.json` (its `docs/new-sources-file.md`). The answers of the owner are here, in `.marcel/new-places.json`.
export const FOUND_FILE = '.new-sources.json';
export const ANSWERS_FILE = 'new-places.json';
const VERSION = 1;

type Above = { readonly kind: string; readonly id: string; readonly name: string };
type Found = { readonly kind: string; readonly id: string; readonly name: string; readonly above?: Above; readonly flags: ReadonlyArray<string> };

// `notCopied`: how many places the first look found outside the store. None of them is new.
// `joined`: the new channels and libraries of a place that the store has. An update copies them, and nobody asks.
export type FoundPlaces = { readonly firstLookAt: string; readonly notCopied: number; readonly found: ReadonlyArray<Found>; readonly joined: ReadonlyArray<Found> };

export type Answer = 'yes' | 'no';
// `firstLookTold`: the first look that the owner heard about. The answers are by the id of Microsoft, so a new name changes nothing.
// `told`: the sites and the parts that he heard about. Nobody asks about them, so one time is enough.
// `inPlan`: the joined parts that a plan named, each with the day of that plan.
export type Answers = {
  readonly firstLookTold: string;
  readonly answers: ReadonlyMap<string, Answer>;
  readonly told: ReadonlySet<string>;
  readonly inPlan: ReadonlyMap<string, string>;
};

// A place to ask about. `with`: what comes with it, in words. `ids`: the place and what came into its question.
export type Place = {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly with: ReadonlyArray<string>;
  readonly ids: ReadonlyArray<string>;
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
  const { kind, id, name, parent, copy } = fieldsOf(value);
  if (typeof kind !== 'string' || typeof id !== 'string' || typeof name !== 'string') return [];
  const { kind: aboveKind, id: aboveId, name: aboveName } = fieldsOf(parent);
  const above =
    typeof aboveKind === 'string' && typeof aboveId === 'string'
      ? { above: { kind: aboveKind, id: aboveId, name: typeof aboveName === 'string' ? plainText(aboveName, LONGEST_NAME) : '' } }
      : {};
  return [{ kind, id, name: plainText(name, LONGEST_NAME), ...above, flags: flagsIn(copy) }];
};

// Microsoft can make the site with the files of a team days after the team. The owner answered on the team then, so the files are a
// question of their own, under an id of their own. A "no" to the team holds for them too.
const withLateFiles = (source: Found): Found => {
  const { kind, id, name, flags } = source;
  const isLate = (kind === 'team' || kind === 'group') && flags.length === 2 && flags[0] === '--site-url';
  return isLate ? { ...source, id: `${id}/files`, above: { kind, id, name } } : source;
};

// Undefined: no look yet, or a file of a later version, which this program must not guess at.
export const parseFound = (text: string): FoundPlaces | undefined => {
  const { version, firstLook, new: entries, joined } = jsonFieldsOf(text);
  if (version !== VERSION) return undefined;
  const { at, notCopied } = fieldsOf(firstLook);
  return {
    firstLookAt: typeof at === 'string' ? at : '',
    notCopied: typeof notCopied === 'number' ? notCopied : 0,
    found: listOf(entries).flatMap((entry) => foundIn(entry).map((source) => withLateFiles(source))),
    joined: listOf(joined).flatMap((entry) => foundIn(entry)),
  };
};

export const parseAnswers = (text: string): Answers => {
  const { firstLookTold, answers, told, inPlan } = jsonFieldsOf(text);
  const known = Object.entries(fieldsOf(answers)).flatMap(([id, value]) => (value === 'yes' || value === 'no' ? [[id, value] as const] : []));
  const days = Object.entries(fieldsOf(inPlan)).flatMap(([id, day]) => (typeof day === 'string' ? [[id, day] as const] : []));
  return {
    firstLookTold: typeof firstLookTold === 'string' ? firstLookTold : '',
    answers: new Map(known),
    told: new Set(listOf(told).filter((id) => typeof id === 'string')),
    inPlan: new Map(days),
  };
};

export const answersText = ({ firstLookTold, answers, told, inPlan }: Answers): string => {
  const days = inPlan.size === 0 ? {} : { inPlan: Object.fromEntries(inPlan) };
  return `${JSON.stringify({ version: VERSION, firstLookTold, answers: Object.fromEntries(answers), told: [...told], ...days }, undefined, 2)}\n`;
};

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

const placeOf = (source: Found, inside: ReadonlyArray<Found>): Place => ({
  id: source.id,
  kind: source.kind,
  name: source.name,
  with: [...(source.kind !== 'site' && source.flags.includes('--site-url') ? ['its files'] : []), ...inside.map((one) => wordsOf(one))],
  ids: [source, ...inside].map(({ id }) => id),
  flags: [source, ...inside].flatMap(({ flags }) => flags),
});

// What the owner did not answer yet. A plan of a new team is in the question on that team. `kinds`: the kinds of the store.
export const openPlaces = ({ found }: FoundPlaces, { answers }: Answers, kinds: ReadonlySet<string>): OpenPlaces => {
  const isChosen = ({ kind }: Found): boolean => (CHOICE_OF.get(kind) ?? []).some((one) => kinds.has(one));
  const open = found.filter(({ id, above }) => !answers.has(id) && answers.get(above?.id ?? '') !== 'no');
  const parts = open.filter((source) => isPart(source) && found.every(({ id }) => id !== source.above?.id));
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
  const names = named.slice(0, MOST_NAMES).map((part) => `${wordsOf(part)} (${part.above?.name ?? ''})`);
  const more = named.length > MOST_NAMES ? ` and ${named.length - MOST_NAMES} more` : '';
  return {
    lines: [`- New inside places that you copy, so it comes into your copy by itself: ${names.join(', ')}${more}`],
    after: { ...answers, inPlan: new Map([...answers.inPlan, ...named.map(({ id }) => [id, today] as const)]) },
  };
};
