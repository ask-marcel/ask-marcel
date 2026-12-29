import { cut } from './failed-part.ts';
import type { Awaited, FirstCopy, NoMail } from './first-copy.ts';
import { isPlace, whyMissing } from './first-copy.ts';
import { SWITCHED_OFF } from './plain-reason.ts';
import type { Told } from './told.ts';
import { asClosed, asShown, isDue, toldIn } from './told.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { withoutLinks } from './utilities/markdown-text.ts';

// What the owner hears of the first copy: each plan names the sources that are not there yet, and one plan names a source
// that Microsoft refused on three days.

// `.marcel/first-copy-told.json`. `awaited`: the sources that a plan named as not there yet, until a plan can say that they came.
type Refusal = Told & { readonly name: string };
type Known = Pick<Awaited, 'kind' | 'name' | 'source' | 'isList'>;
export type ToldCopy = { readonly awaited: ReadonlyArray<Known>; readonly refused: ReadonlyArray<Refusal> };

// `awaited`: not there yet. `refused`: to name in this run. `arrived`: a plan named it as awaited, and it is there.
export type CopyNews = {
  readonly awaited: ReadonlyArray<Awaited>;
  readonly refused: ReadonlyArray<Awaited>;
  readonly arrived: ReadonlyArray<string>;
  // The calendar is not in the store: not yet, Microsoft refuses it, or nobody asked for it. Or the program cannot tell.
  readonly noCalendar?: 'awaited' | 'refused' | 'absent' | 'unsure';
  // The store has no mail, and why.
  readonly noMail?: NoMail;
  // The list of the sync tool is damaged, so another source can be missing too.
  readonly isDamaged?: true;
  // The items of the sources that came late and that are only counted, by their source (`late-source.ts`).
  readonly older?: ReadonlyMap<string, number>;
};

const NAMES = 5;
const MAX_NAME = 60;
const DIGEST_NAME = 120;
const CALENDAR = 'calendar';

// An entry with not all of its fields is none: the program then does not say that the source came.
const knownOf = (value: unknown): ReadonlyArray<Known> => {
  const { kind, name, source, isList } = new Object(value) as Readonly<Record<string, unknown>>;
  if (typeof kind !== 'string' || typeof name !== 'string' || typeof source !== 'string') return [];
  return [{ kind, name, source, ...(isList === true && { isList }) }];
};

export const parseToldCopy = (text: string): ToldCopy => {
  const { awaited, refused } = jsonFieldsOf(text);
  const list = Array.isArray(refused) ? refused.map((one: unknown) => new Object(one) as Readonly<Record<string, unknown>>) : [];
  return {
    awaited: Array.isArray(awaited) ? awaited.flatMap((one: unknown) => knownOf(one)) : [],
    refused: list.flatMap((fields) => (typeof fields['name'] === 'string' ? { name: fields['name'], ...toldIn(fields) } : [])),
  };
};
export const toldCopyText = (told: ToldCopy): string => `${JSON.stringify(told, undefined, 2)}\n`;

// The run that asks: the start of its collect, and the record of a scheduled run that the owner did not continue.
type Run = { readonly startedAt: string; readonly pending: string };

// `hasCalendar`: does the store have the folder of the calendar? Undefined: the program cannot tell.
const calendarOf = ({ missing, refused, unsure }: FirstCopy, hasCalendar: boolean | undefined): Pick<CopyNews, 'noCalendar'> => {
  if (missing.some(({ kind }) => kind === CALENDAR)) return { noCalendar: 'awaited' };
  if (refused.some(({ kind }) => kind === CALENDAR)) return { noCalendar: 'refused' };
  // With a damaged list, a calendar that is there can have only some of its days.
  if (unsure === 'damaged') return { noCalendar: 'unsure' };
  if (hasCalendar !== false) return {};
  return { noCalendar: unsure === undefined ? 'absent' : 'unsure' };
};

// Is a part of a told source not there yet? For `every team`, that is each team.
const isOpen = (told: Known, now: ReadonlyArray<Awaited>): boolean => now.some((one) => one.kind === told.kind && (told.isList === true || one.source === told.source));

// The told sources that are there now. Only the list of the sync tool proves that, so with no such list there is none. Of a source and a
// part of it, only the source.
const arrivedOf = (copy: FirstCopy, told: ToldCopy): ReadonlyArray<Known> => {
  if (copy.unsure !== undefined) return [];
  const there = told.awaited.filter((one) => !isOpen(one, [...copy.missing, ...copy.refused]));
  return there.filter((one) => there.every((other) => other === one || other.kind !== one.kind || other.name !== one.source));
};

export const copyNewsOf = (copy: FirstCopy, told: ToldCopy, { startedAt, pending }: Run, hasCalendar: boolean | undefined): CopyNews => {
  const isTold = (name: string): boolean => told.refused.some((one) => one.name === name && !isDue(one, startedAt, pending));
  return {
    awaited: copy.missing,
    refused: copy.refused.filter((one) => !isPlace(one) && !isTold(one.name)),
    arrived: arrivedOf(copy, told).map(({ name }) => name),
    ...calendarOf(copy, hasCalendar),
    ...(copy.unsure === 'damaged' && { isDamaged: true }),
  };
};

// Must a run make the plan also with nothing new? When the last plan does not say what is missing now.
export const isCopyBehind = ({ awaited, refused, arrived }: CopyNews, told: ToldCopy): boolean =>
  refused.length + arrived.length > 0 || awaited.some(({ name }) => told.awaited.every((one) => one.name !== name));

// The sources that the plan of a run named, and the ones of the plans before that no plan could call there yet.
const awaitedAfter = (copy: FirstCopy, told: ToldCopy): ReadonlyArray<Known> => {
  const now = copy.missing.map(({ kind, name, source, isList }) => ({ kind, name, source, ...(isList === true && { isList }) }));
  const isGone = copy.unsure === undefined ? (one: Known): boolean => !isOpen(one, [...copy.missing, ...copy.refused]) : (): boolean => false;
  return [...now, ...told.awaited.filter((one) => !isGone(one) && now.every(({ name }) => name !== one.name))];
};

// After the plan of a run. A source that is not refused any more goes: when Microsoft refuses it again, it is told again.
export const shownCopy = (copy: FirstCopy, news: CopyNews, told: ToldCopy, { startedAt, pending }: Run): ToldCopy => {
  const before = told.refused.filter(({ name }) => copy.unsure !== undefined || copy.refused.some((one) => one.name === name));
  const known = new Set(before.map(({ name }) => name));
  const fresh = news.refused.filter(({ name }) => !known.has(name)).map(({ name }) => ({ name, shownIn: null, closed: false }));
  return { awaited: awaitedAfter(copy, told), refused: [...before, ...fresh].map((one) => asShown(one, startedAt, pending)) };
};

export const closedCopy = (told: ToldCopy, startedAt: string): ToldCopy => ({ ...told, refused: told.refused.map((one) => asClosed(one, startedAt)) });

const shown = (name: string): string => withoutLinks(cut(name, MAX_NAME));
// What Microsoft refuses for good. When only the list of a team or a site is refused, some of its channels or libraries can be in the copy.
const refusedNameOf = ({ kind, name, isRest }: Awaited): string => {
  const parts = kind === 'team' ? 'channels' : 'libraries';
  return isRest === true ? `the other ${parts} of ${name}` : name;
};

const namesOf = (all: ReadonlyArray<string>): string => {
  const names = all.slice(0, NAMES).map((name) => shown(name));
  const more = all.length > NAMES ? ` and ${all.length - NAMES} more` : '';
  return `${names.join(', ')}${more}`;
};
const asSentence = (text: string): string => `${text.slice(0, 1).toUpperCase()}${text.slice(1)}`;

const DAMAGED = 'the list of the missing sources is damaged, so Ask Marcel cannot tell if your copy has each source.';

// The words of a store that has no mail.
const NO_MAIL: Readonly<Record<NoMail, string>> = {
  awaited: 'Your mail is not in the copy yet.',
  refused: 'Ask Marcel has no access to your mail.',
  absent: 'Your mail is not in the copy.',
};
export const mailWords = (noMail: NoMail): string => NO_MAIL[noMail];

// Mail that is still to come has its line with the other missing sources.
const mailLines = (noMail: NoMail | undefined): ReadonlyArray<string> =>
  noMail === undefined || noMail === 'awaited' ? [] : [`- **${mailWords(noMail)}** This plan knows nothing of it.`];

// One line for each reason.
const sourceLines = ({ awaited, refused, isDamaged }: CopyNews): ReadonlyArray<string> => {
  const byReason = Map.groupBy(awaited, (one) => whyMissing(one));
  const missing = [...byReason].map(([reason, sources]) => `- **Not in your copy yet: ${namesOf(sources.map(({ name }) => name))}.** ${asSentence(reason)}`);
  const waiting = isDamaged === true ? [...missing, `- **Not known:** ${DAMAGED}`] : missing;
  return refused.length === 0
    ? waiting
    : [...waiting, `- **No access: ${namesOf(refused.map((one) => refusedNameOf(one)))}.** Microsoft refuses it. ${SWITCHED_OFF} Ask Marcel goes on without it.`];
};

// The lines of the plan header.
export const firstCopyLines = (news: CopyNews): ReadonlyArray<string> => [...sourceLines(news), ...mailLines(news.noMail)];

// The words of a day with no meeting, when the store has no calendar to know it from.
const NO_CALENDAR = {
  awaited: 'Your calendar is not in the copy yet.',
  refused: 'Ask Marcel has no access to your calendar.',
  absent: 'Your calendar is not in the copy.',
  unsure: 'Ask Marcel cannot tell if your calendar is in the copy.',
} as const;
export const calendarWords = (news: CopyNews | undefined): string | undefined => (news?.noCalendar === undefined ? undefined : NO_CALENDAR[news.noCalendar]);

const named = (text: string): string => cut(text, DIGEST_NAME);

// The agent reads no mail in the digest, and must not take that for a day with no mail.
export const withNoMail = (digest: string, { noMail }: CopyNews): string => {
  if (noMail === undefined) return digest;
  const [title = '', ...rest] = digest.split('\n');
  return [title, '', `${mailWords(noMail)} Never say that there was no new mail.`, ...rest].join('\n');
};

// The section of the digest, after its title.
export const withFirstCopy = (digest: string, news: CopyNews, isBehind: boolean): string => {
  const lines = [
    ...news.awaited.map((one) => `- ${named(one.name)} is not in the copy yet. Reason: ${whyMissing(one)}`),
    ...(news.isDamaged === true ? [`- Not known: ${DAMAGED}`] : []),
    ...news.arrived.map((one) => `- ${named(one)} is in the copy now.`),
    ...news.refused.map((one) => `- ${named(refusedNameOf(one))}: Microsoft refuses it for good. ${SWITCHED_OFF} The plan says it one time, and the run goes on without it.`),
  ];
  const counts = [...(news.older ?? [])].map(([source, count]) => `${named(source)}: ${count}`);
  if (counts.length > 0) lines.push(`- Older items that came with the first copy: ${counts.join(', ')}. They are in the store, and no news one by one.`);
  if (lines.length === 0) return digest;
  const plan = isBehind ? ['', 'Do not stop this run as one with nothing new: make the plan.'] : [];
  const [title = '', ...rest] = digest.split('\n');
  return [title, '', '## Tell the owner: the first copy', '', ...lines, ...plan, '', ...rest.slice(1)].join('\n');
};
