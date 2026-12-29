import { fromWorkspace } from './plugin-outputs.ts';
import type { ScriptPlugin } from './plugin.ts';

// Which script plugins may run at the same time. The program cannot see that two scripts use the same site, sign-in or browser
// profile. Their author can: the word of `side_by_side` names what they share, and plugins with one word never run together.

// The parts of a path, so that two spellings of a folder are equal. In doubt (capital letters) two folders count as one: their
// plugins then only wait for each other.
const partsOf = (folder: string, workspace: string): ReadonlyArray<string> => {
  const parts: string[] = [];
  for (const part of fromWorkspace(folder, workspace).toLowerCase().split(/[/\\]/)) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  }
  return parts;
};

const isInside = (outer: ReadonlyArray<string>, inner: ReadonlyArray<string>): boolean => outer.every((part, index) => inner[index] === part);

// Two plugins that write into one folder could damage the files of each other.
const isShared = (plugin: ScriptPlugin, all: ReadonlyArray<ScriptPlugin>, workspace: string): boolean => {
  if (plugin.output === undefined) return false;
  const own = partsOf(plugin.output, workspace);
  return all.some((other) => {
    if (other === plugin || other.output === undefined) return false;
    const folder = partsOf(other.output, workspace);
    return isInside(own, folder) || isInside(folder, own);
  });
};

// Each line runs its plugins one after the other, and the lines run beside each other. The plugins with no word are one line, the
// first, in the order in which they come: with no word in any file, all is as it was before. The order in a line with a word is the one
// of the names, so that a plugin can read the files of another one.
export const linesOf = (plugins: ReadonlyArray<ScriptPlugin>, workspace: string): ReadonlyArray<ReadonlyArray<ScriptPlugin>> => {
  const lines = Map.groupBy(plugins, (plugin) => (isShared(plugin, plugins, workspace) ? undefined : plugin.sideBySide));
  const common = lines.get(undefined) ?? [];
  lines.delete(undefined);
  return [common, ...lines.values().map((line) => line.toSorted((one, other) => one.name.localeCompare(other.name)))].filter((line) => line.length > 0);
};
