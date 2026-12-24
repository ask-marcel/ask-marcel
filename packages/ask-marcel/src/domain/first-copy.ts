import { plainReason } from './plain-reason.ts';
import { isTime } from './run-state.ts';
import { oneLine } from './synced-source.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// `<store>/.chosen-sources.json` of ask-marcel-office-sync (its `docs/chosen-sources-file.md`): the sources that the owner asked for and that
// are not in the store yet. Each update goes on with them. The program only reads this file.
export const CHOSEN_FILE = '.chosen-sources.json';

// A source of the first copy, or a part of it (`name` has the part in brackets, as the sync tool says it). `reason`: the
// raw text of the last refusal, or '' when no update came to it.
// `source` and `part`: its names in the store. `isList`: every source of the kind, so no single one is known. `isRest`:
// what is still to be listed of a team or a site, beside its parts. `since`: the day on which the owner asked for it.
export type Awaited = {
  readonly kind: string;
  readonly name: string;
  readonly reason: string;
  readonly source: string;
  readonly part?: string;
  readonly isList?: true;
  readonly isRest?: true;
  readonly since?: string;
};

// `missing`: not in the store yet. `refused`: Microsoft refused the access on three days. The sync tool still asks, but
// nobody waits for it. `unsure`: the program cannot tell if this is all, because the list of the sync tool is not there (a
// tool before 0.4.0 has none, and then mostly nothing is missing) or is damaged. `again`: there, but the next collect asks
// for it one time more. Nobody needs to hear of it, and what it brings comes late.
export type FirstCopy = {
  readonly missing: ReadonlyArray<Awaited>;
  readonly refused: ReadonlyArray<Awaited>;
  readonly again?: ReadonlyArray<Awaited>;
  readonly unsure?: 'no-list' | 'damaged';
};

export const COMPLETE: FirstCopy = { missing: [], refused: [] };

const LASTING_DAYS = 3;
// The people of the company are no part of the first copy: nobody waits for them.
const PEOPLE = 'people';
const EVERY = /^(?:the lists of )?every /;
const AT_STEP = /^failed at [^:]+: /;
const NOT_REACHED = /^not in the copy yet/;
const NEXT = 'Ask Marcel did not come to it yet. It goes on by itself.';

const fieldsOf = (value: unknown): Readonly<Record<string, unknown>> => new Object(value) as Record<string, unknown>;
const listOf = (value: unknown): ReadonlyArray<unknown> => (Array.isArray(value) ? value : []);
const textOf = (value: unknown): string => (typeof value === 'string' ? oneLine(value) : '');

const isRefused = (fields: Readonly<Record<string, unknown>>): boolean => listOf(fields['refused']).length >= LASTING_DAYS;

const sinceOf = ({ since }: Readonly<Record<string, unknown>>): { readonly since?: string } => (isTime(since) ? { since } : {});

type Judged = { readonly source: Awaited; readonly isRefused: boolean };

// One entry: the source itself, or each part of it that is missing (`parts` of a team or a site, `of` of a list). With
// `unlisted`, the owner asked for more of it than its parts, and the reason and the days of the entry are about its own list.
// `isList`: an entry of `asked`. With another name than `every ...` it is one source (`your OneDrive`).
const judgedIn = (value: unknown, isList: boolean): ReadonlyArray<Judged> => {
  const fields = fieldsOf(value);
  const [kind, name] = [textOf(fields['kind']), textOf(fields['name'])];
  const list = { ...(isList && EVERY.test(name) && { isList: true as const }), ...sinceOf(fields) };
  if (kind === '' || name === '' || kind === PEOPLE) return [];
  const parts = [...listOf(fields['parts']), ...listOf(fields['of'])].map((part) => fieldsOf(part)).filter((part) => textOf(part['name']) !== '');
  // A list of the groups or the sites (`of`) with nothing in it misses nothing.
  if (Array.isArray(fields['of']) && parts.length === 0) return [];
  const whole = { source: { kind, name, reason: textOf(fields['reason']), source: name, ...list }, isRefused: isRefused(fields) };
  const ofParts = parts.map((of) => {
    const part = textOf(of['name']);
    return { source: { kind, name: `${name} (${part})`, reason: textOf(of['reason']), source: name, part, ...list }, isRefused: isRefused(of) };
  });
  if (parts.length === 0) return [whole];
  return fields['unlisted'] === true ? [{ ...whole, source: { ...whole.source, isRest: true } }, ...ofParts] : ofParts;
};

// Undefined for a text that is not this file.
export const parseFirstCopy = (text: string): FirstCopy | undefined => {
  const { sources, asked } = jsonFieldsOf(text);
  if (!Array.isArray(sources)) return undefined;
  const judged = [...sources.flatMap((value: unknown) => judgedIn(value, false)), ...listOf(asked).flatMap((value) => judgedIn(value, true))];
  return { missing: judged.flatMap((one) => (one.isRefused ? [] : [one.source])), refused: judged.flatMap((one) => (one.isRefused ? [one.source] : [])) };
};

// The words for a source of the owner that Microsoft refuses: there is no other person to ask.
const REFUSED = 'Microsoft refused the access.';
export const SWITCHED_OFF = 'Perhaps it is switched off for your account.';
const OWN_KINDS: ReadonlySet<string> = new Set(['mailbox', 'calendar', 'todo', 'chats']);

// Why a source is not there, in words for the owner.
export const whyMissing = ({ kind, part, reason }: Pick<Awaited, 'kind' | 'part' | 'reason'>): string => {
  const cause = reason.replace(AT_STEP, '');
  if (cause === '' || NOT_REACHED.test(cause)) return NEXT;
  const why = plainReason(cause);
  return part === undefined && OWN_KINDS.has(kind) && why.startsWith(REFUSED) ? `${REFUSED} ${SWITCHED_OFF} Ask Marcel tries again by itself.` : why;
};

// The folder of the store that holds the sources of a kind. The row of a refused list (`every team`) has its name as the source.
const FOLDERS: ReadonlyMap<string, string> = new Map([
  ['chats', 'Chats'],
  ['group', 'Group inboxes'],
  ['lists', 'SharePoint lists'],
  ['notebook', 'OneNote'],
  ['plan', 'Planner'],
  ['site', 'SharePoint sites'],
  ['team', 'Teams'],
  ['todo', 'To Do'],
]);

type Named = { readonly kind: string; readonly source: string; readonly part?: string };

// The row of a group or of the lists of a site has one more word after the name, always the same one. A name that only
// starts in the same way is another source: `Sales (EMEA)` is not `Sales`.
const WORDS: ReadonlyMap<string, string> = new Map([
  ['group', ' (group inbox)'],
  ['lists', ' (lists)'],
]);

const isAbout = (one: Awaited, row: Named): boolean => {
  if (one.kind !== row.kind) return false;
  if (one.isList === true) return row.source === FOLDERS.get(row.kind);
  const names = [one.source, `${one.source}${WORDS.get(row.kind) ?? ''}`];
  return names.includes(row.source) && (one.part === row.part || (one.part === undefined && one.isRest !== true));
};

// Is a row of the problem file about a source that is not there yet? `part`: the channel or the library, as the skill names it
// (`channel Deals`) or as the row does.
export const isInFirstCopy = (copy: FirstCopy | undefined, { kind, source, part }: Named): boolean => {
  const row = { kind, source, ...(part !== undefined && { part: part.replace(/^(?:library|channel|chat) /, '') }) };
  return [...(copy?.missing ?? []), ...(copy?.refused ?? [])].some((one) => isAbout(one, row));
};

// A chat or a channel that refuses the owner has a list of its own (`no-access-whole.ts`). The team or the chats as a whole have none.
const PLACE_KINDS: ReadonlySet<string> = new Set(['chats', 'team']);
export const isPlace = ({ kind, part, isList }: Awaited): boolean => part !== undefined && isList !== true && PLACE_KINDS.has(kind);
