import { LAST_TRY } from './plain-reason.ts';

// How long the plugins of a run took, and the slowest one. Only from 5 minutes on: then the owner can see where his time goes.
export type TimedSource = { readonly source: string; readonly seconds: number };

const FROM_SECONDS = 300;
const SECONDS_IN_MINUTE = 60;
// The rows of `collect` that are no plugin.
const NO_PLUGIN: ReadonlySet<string> = new Set(['ask-marcel-office-sync', 'prune']);
const isPlugin = ({ source }: TimedSource): boolean => !NO_PLUGIN.has(source) && !source.startsWith(LAST_TRY);

const timeOf = (seconds: number): string => {
  const minutes = Math.round(seconds / SECONDS_IN_MINUTE);
  if (minutes === 0) return 'less than a minute';
  return minutes === 1 ? '1 minute' : `${minutes} minutes`;
};

// `together`: the time from the first start to the last end, when some plugins ran side by side. Their sum is then more than the owner waited.
export const slowPluginsLine = (sources: ReadonlyArray<TimedSource>, together?: number): string | undefined => {
  const plugins = sources.filter((one) => isPlugin(one)).toSorted((one, other) => other.seconds - one.seconds);
  const slowest = plugins.at(0);
  const total = together ?? plugins.reduce((sum, { seconds }) => sum + seconds, 0);
  if (slowest === undefined || total < FROM_SECONDS) return undefined;
  if (plugins.length === 1) return `The plugin ${slowest.source} took ${timeOf(total)}.`;
  return `The plugins took ${timeOf(total)}. The slowest: ${slowest.source}, ${timeOf(slowest.seconds)}.`;
};
