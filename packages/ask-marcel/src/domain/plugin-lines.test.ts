import { describe, expect, it } from 'bun:test';
import { linesOf } from './plugin-lines.ts';
import type { ScriptPlugin } from './plugin.ts';
import { parsePlugin, pluginNameUnsafe } from './plugin.ts';

const script = (name: string, sideBySide?: string, output?: string): ScriptPlugin => ({
  name: pluginNameUnsafe(name),
  kind: 'script',
  rules: '',
  run: `bun ${name}.ts`,
  sideBySide,
  output,
});
const named = (...plugins: ReadonlyArray<ScriptPlugin>): ReadonlyArray<string> => linesOf(plugins, 'C:/work').map((line) => line.map(({ name }) => name).join(' '));
const fileWith = (line: string): string => ['---', 'kind: script', 'run: bun x.ts', line, '---', '## Read'].join('\n');

describe('which plugins may run at the same time', () => {
  it('keeps all plugins with no word in one line, in their order, as before', () => {
    expect(named(script('a'), script('b'), script('c'))).toEqual(['a b c']);
    expect(named()).toEqual([]);
  });

  it('gives each word a line of its own beside it, and starts the line with no word first', () => {
    expect(named(script('a', 'crm'), script('b'), script('c', 'web'), script('d', 'crm'), script('e'))).toEqual(['b e', 'a d', 'c']);
    expect(named(script('a', 'crm'), script('b', 'web'))).toEqual(['a', 'b']);
  });

  it('puts the plugins of one word in the order of their names: the disk can list them in any order', () => {
    expect(named(script('d', 'crm'), script('c'), script('b', 'crm'), script('a'))).toEqual(['c a', 'b d']);
  });

  it('makes one line of two words that share an output folder, with every other plugin of the two words', () => {
    expect(named(script('a', 'crm', 'out/x'), script('b', 'web', 'out/x'), script('c', 'web', 'out/y'))).toEqual(['a b c']);
    expect(named(script('crm-a', 'crm', 'out/x'), script('hr-b', 'hr', 'out/x'), script('crm-c', 'crm', 'out/c'))).toEqual(['crm-a crm-c hr-b']);
  });

  it('ties two plugins through a third one that comes last', () => {
    expect(named(script('d', 'crm', 'out/x'), script('c', 'web', 'out/y'), script('b', 'hr'), script('a', 'own', 'out'))).toEqual(['a c d', 'b']);
  });

  it('puts a whole word into the line with no word when one of its plugins shares a folder with a plugin there', () => {
    expect(named(script('d', 'crm'), script('c', undefined, 'out/x'), script('b', 'crm', 'out/x'), script('a'), script('e', 'web'))).toEqual(['c a b d', 'e']);
  });

  it('leaves the plugins of one word and one folder in their own line beside a plugin with no word', () => {
    expect(named(script('crm-2', 'crm', 'out/x/day'), script('aa'), script('crm-1', 'crm', 'out/x'))).toEqual(['aa', 'crm-1 crm-2']);
  });

  it('sees one folder in its other spellings, and a folder inside the other one', () => {
    for (const other of ['out/x/', './out/x', 'OUT/X', String.raw`out\x`, 'C:/work/out/x', 'out//x', 'out/x/day', 'out', '.']) {
      expect([other, ...named(script('a', 'crm', 'out/x'), script('b', 'web', other))]).toEqual([other, 'a b']);
    }
    for (const other of ['out/xy', 'out/y', 'C:/other/out/x']) {
      expect([other, ...named(script('a', 'crm', 'out/x'), script('b', 'web', other))]).toEqual([other, 'a', 'b']);
    }
  });

  it('leaves a plugin that names no output folder in the line of its word, also beside one that writes into the whole workspace', () => {
    expect(named(script('a', 'crm'), script('b', 'web', '.'))).toEqual(['a', 'b']);
    expect(named(script('a', 'crm', '.'), script('b', 'web'))).toEqual(['a', 'b']);
  });

  it('follows a step back to the folder where it ends', () => {
    expect(named(script('a', 'crm', '../work/out/x'), script('b', 'web', 'out/x'))).toEqual(['a b']);
    expect(named(script('a', 'crm', 'out/../in'), script('b', 'web', 'out/x'))).toEqual(['a', 'b']);
  });
});

describe('the side_by_side line of a script plugin', () => {
  it('takes a word', () => {
    for (const word of ['crm', 'crm-2']) expect(parsePlugin('x.md', fileWith(`side_by_side: ${word}`))).toMatchObject({ ok: true, value: { sideBySide: word } });
  });

  it('refuses another value with its reason', () => {
    for (const value of ['CRM', 'my crm', '2', '']) {
      const message = `side_by_side must be a word of lower-case letters, digits and hyphens, with a letter first, not "${value}"`;
      expect(parsePlugin('x.md', fileWith(`side_by_side: ${value}`))).toEqual({ ok: false, error: { message } });
    }
  });

  it('is refused in a rule plugin', () => {
    const rule = ['---', 'kind: rule', 'steps: plan', 'side_by_side: crm', '---', '## Rules', '- A rule.'].join('\n');
    expect(parsePlugin('rule.md', rule)).toEqual({ ok: false, error: { message: 'a rule plugin cannot start a program: remove side_by_side' } });
  });
});
