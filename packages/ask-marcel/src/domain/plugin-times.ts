import { isTime } from './run-state.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { localOf } from './zone-time.ts';

// A script plugin with an `every_hours` line is not started in each run: between two of its runs, the plan uses the files that it
// wrote. `.marcel/plugin-times.json` keeps the last run of each such plugin. A file that is damaged or gone only means that the
// plugin is asked again.

// `at`: the start of the collect that started it. `good`: the same for its last good run, or null when it had none.
export type PluginTime = { readonly name: string; readonly at: string; readonly good: string | null; readonly result: 'done' | 'failed' | 'stopped' };

// `dataOf`: from when its files are, or null. `next`: when its hours are over. `isStopped`: its last run passed its time limit.
export type RestingPlugin = { readonly name: string; readonly dataOf: string | null; readonly next: string; readonly isStopped: boolean };

const MS_IN_HOUR = 3_600_000;
// A run at a fixed hour starts some seconds earlier or later each time. Without this, a plugin with 6 hours would wait 8 in runs that
// come each 2 hours. It is no help for a run that starts much earlier, or for the day of 23 hours: the guide says 20 for once a day.
const EARLY_MS = 600_000;

// Undefined: the plugin is due. A run that failed is tried again at once. One that was stopped at its time limit rests as a good one:
// else each run would wait for that limit. `yesAt`: the owner's last yes; one after the last run means that something changed.
export const restOf = (everyHours: number | undefined, last: PluginTime | undefined, yesAt: string | undefined, now: Date): RestingPlugin | undefined => {
  if (everyHours === undefined || last === undefined || last.result === 'failed') return undefined;
  const from = Date.parse(last.at);
  const next = from + everyHours * MS_IN_HOUR;
  if (now.getTime() < from || now.getTime() >= next - EARLY_MS || Date.parse(yesAt ?? '') > from) return undefined;
  return { name: last.name, dataOf: last.good, next: new Date(next).toISOString(), isStopped: last.result === 'stopped' };
};

const RESULTS: ReadonlySet<unknown> = new Set(['done', 'failed', 'stopped']);
const isPluginTime = (value: unknown): value is PluginTime => {
  const { name, at, good, result } = new Object(value) as Readonly<Record<string, unknown>>;
  return typeof name === 'string' && isTime(at) && (good === null || isTime(good)) && RESULTS.has(result);
};

export const parsePluginTimes = (text: string): ReadonlyArray<PluginTime> => {
  const { plugins } = jsonFieldsOf(text);
  return Array.isArray(plugins) ? plugins.filter((one) => isPluginTime(one)) : [];
};

export const pluginTimesText = (times: ReadonlyArray<PluginTime>): string =>
  `${JSON.stringify({ version: 1, plugins: times.toSorted((one, other) => one.name.localeCompare(other.name)) }, undefined, 2)}\n`;

const isResting = (value: unknown): value is RestingPlugin => {
  const { name, dataOf, next, isStopped } = new Object(value) as Readonly<Record<string, unknown>>;
  return typeof name === 'string' && (dataOf === null || isTime(dataOf)) && isTime(next) && typeof isStopped === 'boolean';
};

// The plugins that the collect of the run did not start. An older collect names none.
export const restingOf = (collectText: string): ReadonlyArray<RestingPlugin> => {
  const { restingPlugins } = jsonFieldsOf(collectText);
  return Array.isArray(restingPlugins) ? restingPlugins.filter((one) => isResting(one)) : [];
};

// An owner who reads only the plan sees that the data of a plugin is older than the rest, and since when.
export const restingLines = (resting: ReadonlyArray<RestingPlugin> | undefined, now: Date, zone: string): ReadonlyArray<string> => {
  const today = localOf(now.toISOString(), zone).day;
  const timeOf = (time: string): string => {
    const local = localOf(time, zone);
    return local.day === today ? local.time : `${local.day} ${local.time}`;
  };
  return (resting ?? []).map(({ name, dataOf, next, isStopped }) => {
    const stopped = isStopped ? 'its last run was stopped at its time limit, ' : '';
    const data = dataOf === null ? 'no complete run known' : `data as of ${timeOf(dataOf)}`;
    return `- Not asked again: **${name}** (${stopped}${data}, next after ${timeOf(next)})`;
  });
};
