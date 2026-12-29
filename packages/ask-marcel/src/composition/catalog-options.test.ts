import { describe, expect, it } from 'bun:test';
import { CATALOG } from './catalog.ts';
import { parseOptions, USAGE } from './options.ts';

const read = (...argv: ReadonlyArray<string>): unknown => {
  const parsed = parseOptions(argv, 'C:/work');
  return parsed.ok ? parsed.value : parsed.error.message.split('\n', 1)[0];
};
const pluginsFolder = 'C:/work/.marcel/plugins';

describe('plugins --catalog on the command line', () => {
  it('gives the list with no name, and one plugin with a name', () => {
    for (const words of [['--catalog'], ['--catalog', '--workspace', 'C:/work'], ['--workspace', 'C:/work', '--catalog']])
      expect(read('plugins', ...words)).toEqual({ command: 'plugins-catalog', pluginsFolder });
    for (const words of [['--catalog', 'week-ahead'], ['--catalog=week-ahead'], ['--catalog', 'week-ahead', '--workspace', 'C:/work']])
      expect(read('plugins', ...words)).toEqual({ command: 'plugins-catalog', pluginsFolder, name: 'week-ahead' });
    expect(USAGE).toContain('[--catalog [<name>]]');
  });

  it('refuses a line that is not clear', () => {
    expect(read('plugins', '--catalog', 'one', 'two')).toBe('plugins does not know "two"');
    expect(read('plugins', '--catalog', '--catalog')).toBe('plugins: --catalog is there two times');
    expect(read('plugins', '--catalog', 'one', '--draft', 'one')).toBe('plugins takes --draft or --catalog, not both');
    expect(read('plugins', 'approve', 'one', '--catalog')).toBe('plugins approve does not know "--catalog"');
  });
});

describe('the catalogue inside the program', () => {
  it('has the ten plugins, each with its whole text', () => {
    expect(CATALOG).toHaveLength(10);
    for (const { name, title, gets, reads, changes, hasTable, text } of CATALOG) {
      expect([name, title, gets, reads, changes].every((one) => one.length > 0)).toBe(true);
      expect(text.startsWith('---\nkind: rule\n')).toBe(true);
      expect(text.includes('\n## Map\n')).toBe(hasTable);
    }
  });
});
