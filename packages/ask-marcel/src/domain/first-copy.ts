import { plainReason } from './plain-reason.ts';
import { oneLine } from './synced-source.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `<store>/.chosen-sources.json` of ask-marcel-office-sync (its `docs/chosen-sources-file.md`): the sources that the owner asked for and that
// are not in the store yet. Each update goes on with them. The program only reads this file.
export const CHOSEN_FILE = '.chosen-sources.json';

// A source of the first copy, or a part of it (`name` has the part in brackets, as the sync tool says it). `reason`: the
// raw text of the last refusal, or '' when no update came to it.
export type Awaited = { readonly kind: string; readonly name: string; readonly reason: string };

// `missing`: not in the store yet. `refused`: Microsoft refused the access on three days. The sync tool still asks, but
// nobody waits for it.
export type FirstCopy = { readonly missing: ReadonlyArray<Awaited>; readonly refused: ReadonlyArray<Awaited> };

export const COMPLETE: FirstCopy = { missing: [], refused: [] };

const LASTING_DAYS = 3;
// The people of the company are no part of the first copy: nobody waits for them.
const PEOPLE = 'people';
const AT_STEP = /^failed at [^:]+: /;
const NOT_REACHED = /^not in the copy yet/;
const NEXT = 'Ask Marcel did not come to it yet. It goes on by itself.';

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Record<string, unknown>;
const listOf = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);
const textOf = (value: unknown): string => (typeof value === 'string' ? oneLine(value) : '');

const isRefused = (fields: Readonly<Record<string, unknown>>): boolean => listOf(fields['refused']).length >= LASTING_DAYS;

type Judged = { readonly source: Awaited; readonly isRefused: boolean };

// One entry: the source itself, or each part of it that is missing (`parts` of a team or a site, `of` of a list). With
// `unlisted`, the owner asked for more of it than its parts, and the reason and the days of the entry are about its own list.
const judgedIn = (value: unknown): ReadonlyArray<Judged> => {
  const fields = fieldsOf(value);
  const [kind, name] = [textOf(fields['kind']), textOf(fields['name'])];
  if (kind === '' || name === '' || kind === PEOPLE) return [];
  const parts = [...listOf(fields['parts']), ...listOf(fields['of'])].map((part) => fieldsOf(part)).filter((part) => textOf(part['name']) !== '');
  // A list of the groups or the sites (`of`) with nothing in it misses nothing.
  if (Array.isArray(fields['of']) && parts.length === 0) return [];
  const whole = { source: { kind, name, reason: textOf(fields['reason']) }, isRefused: isRefused(fields) };
  const ofParts = parts.map((part) => ({ source: { kind, name: `${name} (${textOf(part['name'])})`, reason: textOf(part['reason']) }, isRefused: isRefused(part) }));
  return parts.length === 0 || fields['unlisted'] === true ? [whole, ...ofParts] : ofParts;
};

// Undefined for a text that is not this file.
export const parseFirstCopy = (text: string): FirstCopy | undefined => {
  const { sources, asked } = jsonFieldsOf(text);
  if (!Array.isArray(sources)) return undefined;
  const judged = [...sources, ...listOf(asked)].flatMap((value: unknown) => judgedIn(value));
  return { missing: judged.flatMap((one) => (one.isRefused ? [] : [one.source])), refused: judged.flatMap((one) => (one.isRefused ? [one.source] : [])) };
};

// Why a source is not there, in words for the owner.
export const whyMissing = ({ reason }: Awaited): string => {
  const cause = reason.replace(AT_STEP, '');
  return cause === '' || NOT_REACHED.test(cause) ? NEXT : plainReason(cause);
};
