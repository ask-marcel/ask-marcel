import type { CollectRecord } from '../domain/collect-record.ts';
import type { ZoneLine, ZoneNews } from '../domain/zone-news.ts';
import { closedNews, dueLines, parseZoneNews, shownNews, trueNews, waitingLine, zoneNewsText } from '../domain/zone-news.ts';
import { isSameZone } from '../domain/zone-time.ts';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { Files } from './ports/files.ts';

const newsPath = (home: string): string => `${home}/zone-news.json`;

const textAt = async (files: Files, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};

const readNews = async (files: Files, home: string): Promise<ZoneNews> => parseZoneNews(await textAt(files, newsPath(home)));

// True when the file holds `news`. An unchanged file is not written again.
const writeNews = async (files: Files, home: string, news: ZoneNews, before: ZoneNews): Promise<boolean> => {
  if (zoneNewsText(news) === zoneNewsText(before)) return true;
  const written = await files.writeText(newsPath(home), zoneNewsText(news));
  return written.ok;
};

// Before the update of the store: a run that stops in it leaves the line for the next plan. False: it is not kept.
export const keepZoneLine = async (files: Files, home: string, kind: keyof ZoneNews, line: Pick<ZoneLine, 'line' | 'zone'>): Promise<boolean> => {
  const before = await readNews(files, home);
  return writeNews(files, home, { ...before, [kind]: waitingLine(line, before[kind]) }, before);
};

// The store gets the zone of the profile now, so a reason that no owner heard is no longer true. True: there was one.
export const dropKeptLine = async (files: Files, home: string): Promise<boolean> => {
  const before = await readNews(files, home);
  const { zoneKept, ...rest } = before;
  return zoneKept !== undefined && !zoneKept.closed && writeNews(files, home, rest, before);
};

// The lines for the plan of this run, and the mark that they stand in it, for after the plan is written. A collect that
// did not update the store closes no run, so its plan has none: the lines wait for the next one.
export type PlanZoneLines = { readonly lines: ReadonlyArray<string>; readonly markShown: () => Promise<boolean> };

// `storeConfig`: the settings of the store, which name the zone that it has now.
export const zoneLinesFor = async (files: Files, home: string, { ok, startedAt }: CollectRecord, storeConfig: string): Promise<PlanZoneLines> => {
  if (!ok) return { lines: [], markShown: async () => true };
  const [news, pending] = [await readNews(files, home), await textAt(files, `${home}/pending-run.json`)];
  const { timezone } = jsonFieldsOf(await textAt(files, storeConfig));
  const told = trueNews(news, (zone) => typeof timezone === 'string' && isSameZone(zone, timezone));
  return { lines: dueLines(told, startedAt, pending), markShown: async () => writeNews(files, home, { ...news, ...shownNews(told, startedAt, pending) }, news) };
};

// After the close of a run whose plan had the lines: the owner was told. A mark that cannot be written lets them come again.
export const closeZoneLines = async (files: Files, home: string, { startedAt }: CollectRecord): Promise<boolean> => {
  const news = await readNews(files, home);
  return writeNews(files, home, closedNews(news, startedAt), news);
};
