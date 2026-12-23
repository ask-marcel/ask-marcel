import type { PluginChange } from './changes.ts';
import type { Plugin } from './plugin.ts';

export type PluginOutput = { readonly plugin: string; readonly folder: string };

// A full path (a drive letter, or a first `/` or `\\`) is kept. Another path is from the workspace folder.
const FULL_PATH = /^(?:[A-Za-z]:|[/\\])/;

export const fromWorkspace = (path: string, workspace: string): string => (FULL_PATH.test(path) ? path : `${workspace}/${path}`);

// The output folder of each plugin that names one: only a script plugin reads an `output` line.
export const outputFolders = (plugins: ReadonlyArray<Plugin>, workspace: string): ReadonlyArray<PluginOutput> =>
  plugins.flatMap(({ name, output }) => (output === undefined ? [] : { plugin: name, folder: fromWorkspace(output, workspace) }));

export const pluginChanges = (output: PluginOutput, files: ReadonlyArray<{ readonly path: string; readonly modifiedAt: string }>, cursor: number): ReadonlyArray<PluginChange> =>
  files.flatMap(({ path, modifiedAt }) =>
    Date.parse(modifiedAt) > cursor ? { source: 'plugin', group: 'news', kind: 'changed', plugin: output.plugin, path, at: modifiedAt } : []
  );
