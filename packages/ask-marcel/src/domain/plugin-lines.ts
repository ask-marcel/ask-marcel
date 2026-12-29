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
const isOneFolder = (one: ScriptPlugin, other: ScriptPlugin, workspace: string): boolean => {
  if (one.output === undefined || other.output === undefined) return false;
  const [folder, second] = [partsOf(one.output, workspace), partsOf(other.output, workspace)];
  return isInside(folder, second) || isInside(second, folder);
};

type Line = ReadonlyArray<ScriptPlugin>;
// By name, so that a plugin can read the files of another one with its word. Those with no word are equal here: they come first and
// keep their order.
const nameOf = (plugin: ScriptPlugin | undefined): string => (plugin?.sideBySide === undefined ? '' : plugin.name);
const inOrder = (one: ScriptPlugin | undefined, other: ScriptPlugin | undefined): number => nameOf(one).localeCompare(nameOf(other));

// Each line runs its plugins one after the other, and the lines run beside each other. Two plugins with one word (or both with none) or
// with one folder are in one line, also when only a third one ties them. With no word in any file, all is as it was before.
export const linesOf = (plugins: ReadonlyArray<ScriptPlugin>, workspace: string): ReadonlyArray<Line> => {
  const lines = plugins.reduce<ReadonlyArray<Line>>((before, plugin) => {
    const isTied = (line: Line): boolean => line.some((other) => other.sideBySide === plugin.sideBySide || isOneFolder(other, plugin, workspace));
    return [...before.filter((line) => !isTied(line)), [...before.filter((line) => isTied(line)).flat(), plugin]];
  }, []);
  return lines.map((line) => line.toSorted(inOrder)).toSorted(([one], [other]) => inOrder(one, other));
};
