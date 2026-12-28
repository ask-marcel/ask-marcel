import type { WaitingPlugin } from './plugin-approval.ts';

// A plugin that waits for the owner's yes is off, and the run works without it. The plan names each one, so that an owner
// who reads only the plan sees why the data of a plugin is not there, and how it comes back.
export type OffPlugin = Pick<WaitingPlugin, 'name' | 'why' | 'files'>;

export const offPluginsOf = (waiting: ReadonlyArray<WaitingPlugin> | undefined): ReadonlyArray<OffPlugin> => (waiting ?? []).map(({ name, why, files }) => ({ name, why, files }));

const lastPartOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const reasonOf = ({ why, files }: OffPlugin): string =>
  why === 'new' ? 'new, and it waits for your yes' : `changed since your yes: ${files.map((file) => lastPartOf(file)).join(', ')}`;

export const offPluginLines = (plugins: ReadonlyArray<OffPlugin>): ReadonlyArray<string> =>
  plugins.map(
    (plugin) =>
      `- Plugin **${plugin.name}** is off (${reasonOf(plugin)}). This run worked without it. To switch it on, say "Ask Marcel, switch on the plugin ${plugin.name}": you see it first, and then you say yes or no.`
  );
