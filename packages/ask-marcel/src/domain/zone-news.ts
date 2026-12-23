import { runStamp } from './run-stamp.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// What the owner must hear about the zone of the store. A collect finds it, and can then fail, stop or have nothing new:
// the owner reads the plan. So a line waits until a run that updated the store wrote it in its plan and closed.
export type ZoneLine = {
  readonly line: string;
  // The zone that the store gets with this change. An update that fails can leave the store in its old zone.
  readonly zone?: string;
  // The start of the collect whose plan has the line, or null when no plan has it.
  readonly shownIn: string | null;
  // True after that run closed.
  readonly closed: boolean;
};
export type ZoneNews = { readonly zoneKept?: ZoneLine; readonly zoneChanged?: ZoneLine };

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === 'object' && value !== null;

const lineIn = (value: unknown): ZoneLine | undefined => {
  if (!isRecord(value) || typeof value['line'] !== 'string') return undefined;
  const { line, zone, shownIn, closed } = value;
  const shown = typeof shownIn === 'string' && !Number.isNaN(Date.parse(shownIn)) ? shownIn : null;
  return { line, ...(typeof zone === 'string' && { zone }), shownIn: shown, closed: closed === true };
};

export const parseZoneNews = (text: string): ZoneNews => {
  const fields = jsonFieldsOf(text);
  const [zoneKept, zoneChanged] = [lineIn(fields['zoneKept']), lineIn(fields['zoneChanged'])];
  return { ...(zoneKept !== undefined && { zoneKept }), ...(zoneChanged !== undefined && { zoneChanged }) };
};

export const zoneNewsText = (news: ZoneNews): string => `${JSON.stringify(news, undefined, 2)}\n`;

// A line that waits already goes on to wait: its text is the same.
export const waitingLine = (news: Pick<ZoneLine, 'line' | 'zone'>, before: ZoneLine | undefined): ZoneLine =>
  before !== undefined && before.line === news.line && !before.closed ? before : { ...news, shownIn: null, closed: false };

// The lines that are true for a store in one zone: a change that did not happen is not told, and waits for its update.
export const trueNews = (news: ZoneNews, isZoneOfStore: (zone: string) => boolean): ZoneNews => {
  const { zoneChanged, ...rest } = news;
  return zoneChanged === undefined || (zoneChanged.zone !== undefined && !isZoneOfStore(zoneChanged.zone)) ? rest : news;
};

// The lines for the plan of the collect that started at `startedAt`. That run can write its plan again, also after its
// close. `pending`: the record of a scheduled run that the owner did not continue. The owner did not see its plan, so the
// lines of that plan come again.
const isDue = (one: ZoneLine, startedAt: string, pending: string): boolean =>
  !one.closed || one.shownIn === startedAt || (one.shownIn !== null && pending.includes(runStamp(new Date(one.shownIn))));

const mapped = (news: ZoneNews, change: (one: ZoneLine) => ZoneLine): ZoneNews => ({
  ...(news.zoneKept !== undefined && { zoneKept: change(news.zoneKept) }),
  ...(news.zoneChanged !== undefined && { zoneChanged: change(news.zoneChanged) }),
});

export const dueLines = (news: ZoneNews, startedAt: string, pending: string): ReadonlyArray<string> =>
  [news.zoneChanged, news.zoneKept].flatMap((one) => (one !== undefined && isDue(one, startedAt, pending) ? one.line : []));

export const shownNews = (news: ZoneNews, startedAt: string, pending: string): ZoneNews =>
  mapped(news, (one) => (isDue(one, startedAt, pending) && one.shownIn !== startedAt ? { ...one, shownIn: startedAt, closed: false } : one));

export const closedNews = (news: ZoneNews, startedAt: string): ZoneNews => mapped(news, (one) => (one.shownIn === startedAt ? { ...one, closed: true } : one));
