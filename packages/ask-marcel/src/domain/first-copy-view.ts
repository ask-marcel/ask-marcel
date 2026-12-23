import { cut } from './failed-part.ts';
import type { Awaited, FirstCopy } from './first-copy.ts';
import { SWITCHED_OFF, whyMissing } from './first-copy.ts';
import type { Told } from './told.ts';
import { asClosed, asShown, isDue, toldIn } from './told.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// What the owner hears of the first copy: each plan names the sources that are not there yet, and one plan names a source
// that Microsoft refused on three days.

// `.marcel/first-copy-told.json`. `awaited`: the sources that the last plan named as not there yet.
type Refusal = Told & { readonly name: string };
export type ToldCopy = { readonly awaited: ReadonlyArray<string>; readonly refused: ReadonlyArray<Refusal> };

// `awaited`: not there yet. `refused`: to name in this run. `arrived`: the last plan named it as awaited, and it is there.
export type CopyNews = {
  readonly awaited: ReadonlyArray<Awaited>;
  readonly refused: ReadonlyArray<Awaited>;
  readonly arrived: ReadonlyArray<string>;
  // The calendar is not in the store: not yet, or Microsoft refuses it.
  readonly noCalendar?: 'awaited' | 'refused';
};

const NAMES = 5;
const MAX_NAME = 60;
const DIGEST_NAME = 120;
const CALENDAR = 'calendar';
// The chats and channels that refuse the owner have a list of their own (`no-access-whole.ts`).
const LISTED_KINDS: ReadonlySet<string> = new Set(['chats', 'team']);

export const parseToldCopy = (text: string): ToldCopy => {
  const { awaited, refused } = jsonFieldsOf(text);
  const list = Array.isArray(refused) ? refused.map((one: unknown) => new Object(one) as Readonly<Record<string, unknown>>) : [];
  return {
    awaited: Array.isArray(awaited) ? awaited.filter((name) => typeof name === 'string') : [],
    refused: list.flatMap((fields) => (typeof fields['name'] === 'string' ? { name: fields['name'], ...toldIn(fields) } : [])),
  };
};
export const toldCopyText = (told: ToldCopy): string => `${JSON.stringify(told, undefined, 2)}\n`;

// The run that asks: the start of its collect, and the record of a scheduled run that the owner did not continue.
type Run = { readonly startedAt: string; readonly pending: string };

const calendarOf = (copy: FirstCopy): Pick<CopyNews, 'noCalendar'> => {
  if (copy.missing.some(({ kind }) => kind === CALENDAR)) return { noCalendar: 'awaited' };
  return copy.refused.some(({ kind }) => kind === CALENDAR) ? { noCalendar: 'refused' } : {};
};

export const copyNewsOf = (copy: FirstCopy, told: ToldCopy, { startedAt, pending }: Run): CopyNews => {
  const isTold = (name: string): boolean => told.refused.some((one) => one.name === name && !isDue(one, startedAt, pending));
  const now = new Set([...copy.missing, ...copy.refused].map(({ name }) => name));
  return {
    awaited: copy.missing,
    refused: copy.refused.filter(({ kind, name }) => !LISTED_KINDS.has(kind) && !isTold(name)),
    arrived: told.awaited.filter((name) => !now.has(name)),
    ...calendarOf(copy),
  };
};

// Must a run make the plan also with nothing new? When the last plan does not say what is missing now.
export const isCopyBehind = ({ awaited, refused, arrived }: CopyNews, told: ToldCopy): boolean =>
  refused.length + arrived.length > 0 || awaited.some(({ name }) => !told.awaited.includes(name));

// After the plan of a run. A source that is not refused any more goes: when Microsoft refuses it again, it is told again.
export const shownCopy = (copy: FirstCopy, news: CopyNews, told: ToldCopy, { startedAt, pending }: Run): ToldCopy => {
  const before = told.refused.filter(({ name }) => copy.refused.some((one) => one.name === name));
  const known = new Set(before.map(({ name }) => name));
  const fresh = news.refused.filter(({ name }) => !known.has(name)).map(({ name }) => ({ name, shownIn: null, closed: false }));
  return { awaited: copy.missing.map(({ name }) => name), refused: [...before, ...fresh].map((one) => asShown(one, startedAt, pending)) };
};

export const closedCopy = (told: ToldCopy, startedAt: string): ToldCopy => ({ ...told, refused: told.refused.map((one) => asClosed(one, startedAt)) });

const shown = (name: string): string => cut(name, MAX_NAME).replaceAll(/[\\`*_[\]<>|~]/g, String.raw`\$&`);
const namesOf = (sources: ReadonlyArray<Awaited>): string => {
  const names = sources.slice(0, NAMES).map(({ name }) => shown(name));
  const more = sources.length > NAMES ? ` and ${sources.length - NAMES} more` : '';
  return `${names.join(', ')}${more}`;
};
const asSentence = (text: string): string => `${text.slice(0, 1).toUpperCase()}${text.slice(1)}`;

// The lines of the plan header: one for each reason.
export const firstCopyLines = ({ awaited, refused }: CopyNews): ReadonlyArray<string> => {
  const byReason = Map.groupBy(awaited, (one) => whyMissing(one));
  const waiting = [...byReason].map(([reason, sources]) => `- **Not in your copy yet: ${namesOf(sources)}.** ${asSentence(reason)}`);
  return refused.length === 0 ? waiting : [...waiting, `- **No access: ${namesOf(refused)}.** Microsoft refuses it. ${SWITCHED_OFF} Ask Marcel goes on without it.`];
};

// The words of a day with no meeting, when the store has no calendar to know it from.
const NO_CALENDAR = { awaited: 'Your calendar is not in the copy yet.', refused: 'Ask Marcel has no access to your calendar.' } as const;
export const calendarWords = (news: CopyNews | undefined): string | undefined => (news?.noCalendar === undefined ? undefined : NO_CALENDAR[news.noCalendar]);

const named = (text: string): string => cut(text, DIGEST_NAME);

// The section of the digest, after its title.
export const withFirstCopy = (digest: string, news: CopyNews, isBehind: boolean): string => {
  const lines = [
    ...news.awaited.map((one) => `- ${named(one.name)} is not in the copy yet. Reason: ${whyMissing(one)}`),
    ...news.arrived.map((one) => `- ${named(one)} is in the copy now.`),
    ...news.refused.map((one) => `- ${named(one.name)}: Microsoft refuses it for good. ${SWITCHED_OFF} The plan says it one time, and the run goes on without it.`),
  ];
  if (lines.length === 0) return digest;
  const plan = isBehind ? ['', 'Do not stop this run as one with nothing new: make the plan.'] : [];
  const [title = '', ...rest] = digest.split('\n');
  return [title, '', '## Tell the owner: the first copy', '', ...lines, ...plan, '', ...rest.slice(1)].join('\n');
};
