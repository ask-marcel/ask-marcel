#!/usr/bin/env bun
/*
 * Writes scripts/office-commands.txt: each command of the office tools with its options, as they are in the commit that
 * release-pins.json names. The test office-commands.test.ts compares the skill text with this list, so the text cannot
 * name a command that the package does not have. Run it again each time the office pin changes.
 *
 * Usage (from packages/ask-marcel), with a clone of the office repository that has the commit of the pin:
 *   bun run scripts/office-commands.ts <folder of the office repository>
 */
import path from 'node:path';

const HERE = import.meta.dir;
const [clone] = process.argv.slice(2);
if (clone === undefined) throw new Error('Usage: bun run scripts/office-commands.ts <folder of the office repository>');

const pins = (await Bun.file(path.join(HERE, '..', 'release-pins.json')).json()) as { readonly office: { readonly commit: string } };
const { commit } = pins.office;

// One table row of COMMANDS.md: | `name` | text | `--option`, ... | endpoint |. The text can hold a pipe of its own, so the
// options are the first cell that starts with one, not the third cell.
const lineOf = (row: string): string => {
  const [, name = '', ...cells] = row.split('|').map((cell) => cell.trim());
  const options = cells.find((cell) => cell.startsWith('`--')) ?? '';
  return [name.replaceAll('`', ''), ...(options.match(/--[a-z-]+/g) ?? [])].join(' ');
};

const commandsOf = (tool: string): ReadonlyArray<string> => {
  const shown = Bun.spawnSync(['git', '-C', clone, 'show', `${commit}:${tool}/COMMANDS.md`]);
  if (!shown.success) throw new Error(shown.stderr.toString());
  const rows = shown.stdout.toString().split('\n');
  return rows.filter((row) => /^\| `[a-z0-9-]+` \|/.test(row)).map((row) => `${tool} ${lineOf(row)}`);
};

const lines = ['read', 'write'].flatMap((tool) => commandsOf(tool)).toSorted((one, other) => one.localeCompare(other, 'en'));
await Bun.write(path.join(HERE, 'office-commands.txt'), `${[commit, ...lines].join('\n')}\n`);
console.log(`office-commands: ${lines.length} commands of ${commit}`);
