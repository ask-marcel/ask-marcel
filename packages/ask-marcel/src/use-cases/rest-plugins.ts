import type { OffPlugin } from '../domain/off-plugins.ts';
import { parseApprovals } from '../domain/plugin-approval.ts';
import type { PluginTime, RestingPlugin } from '../domain/plugin-times.ts';
import { parsePluginTimes, pluginTimesText, restOf } from '../domain/plugin-times.ts';
import type { Plugin } from '../domain/plugin.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';

export type RestDeps = {
  readonly files: Files;
  readonly logger: Logger;
  readonly home: string;
  readonly isComplete?: boolean;
  // The plugins that wait for the owner's yes. Their files are still there, so their last runs are kept too.
  readonly waiting?: ReadonlyArray<OffPlugin>;
};

// `keep`: how a plugin ended. It is written at once, so that a collect that is stopped later loses no result of a long run.
export type PluginRest = {
  readonly due: ReadonlyArray<Plugin>;
  readonly resting: ReadonlyArray<RestingPlugin>;
  readonly keep: (name: string, result: PluginTime['result']) => Promise<void>;
};

const textAt = async (files: Files, path: string): Promise<string> => {
  const text = await files.readText(path);
  return text.ok ? text.value : '';
};

const hoursOf = (plugin: Plugin): number | undefined => (plugin.kind === 'script' ? plugin.everyHours : undefined);

// Which plugins this collect starts. `now`: its start. All of them when the owner wants everything updated.
export const restPlugins = async ({ files, logger, home, isComplete, waiting = [] }: RestDeps, plugins: ReadonlyArray<Plugin>, now: Date): Promise<PluginRest> => {
  const slow = new Set<string>(plugins.filter((plugin) => hoursOf(plugin) !== undefined).map(({ name }) => name));
  if (slow.size === 0) return { due: plugins, resting: [], keep: async () => {} };
  const path = `${home}/plugin-times.json`;
  const kept = new Set([...slow, ...waiting.map(({ name }) => name)]);
  const times = new Map(parsePluginTimes(await textAt(files, path)).flatMap((one) => (kept.has(one.name) ? [[one.name, one]] : [])));
  const approvals = parseApprovals(await textAt(files, `${home}/plugins-approved.json`));
  const yesOf = (name: string): string | undefined => approvals.find((one) => one.name === name)?.at;
  const resting = isComplete === true ? [] : plugins.flatMap((plugin) => restOf(hoursOf(plugin), times.get(plugin.name), yesOf(plugin.name), now) ?? []);
  const names = new Set<string>(resting.map(({ name }) => name));
  const at = now.toISOString();
  // One save after the other: an older text that is saved last would lose a plugin that ended at the same moment.
  const saveAfter = async (before: Promise<void>): Promise<void> => {
    await before;
    const written = await files.writeText(path, pluginTimesText(times.values().toArray()));
    if (!written.ok) logger.warn('plugin-times.unsaved', { cause: written.error.kind });
  };
  let last = Promise.resolve();
  return {
    due: plugins.filter(({ name }) => !names.has(name)),
    resting,
    keep: async (name, result) => {
      if (!slow.has(name)) return;
      times.set(name, { name, at, good: result === 'done' ? at : (times.get(name)?.good ?? null), result });
      last = saveAfter(last);
      await last;
    },
  };
};
