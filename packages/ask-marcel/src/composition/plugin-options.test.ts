import { describe, expect, it } from 'bun:test';
import { parseOptions, USAGE } from './options.ts';

const read = (...argv: ReadonlyArray<string>): unknown => {
  const parsed = parseOptions(argv, 'C:/work');
  return parsed.ok ? parsed.value : parsed.error.message.split('\n', 1)[0];
};
const pluginsFolder = 'C:/work/.marcel/plugins';

describe('the text that the owner sees before his yes to a plugin', () => {
  it('plugins --draft names one plugin', () => {
    expect(read('plugins', '--draft', 'orders')).toEqual({ command: 'plugins-draft', pluginsFolder, name: 'orders' });
    expect(read('plugins', '--draft')).toBe('plugins: --draft needs a value');
    expect(USAGE).toContain('ask-marcel plugins [--workspace <folder>] [--draft <name>]');
  });

  it('plugins approve --shown takes one plugin and the fingerprint of its text', () => {
    expect(read('plugins', 'approve', 'orders', '--shown', 'a1b2')).toEqual({ command: 'plugins-approve', pluginsFolder, names: ['orders'], shown: 'a1b2' });
    expect(read('plugins', 'approve', 'orders', 'delegate', '--shown', 'a1b2')).toBe('plugins approve --shown takes one plugin');
    expect(read('plugins', 'approve', 'orders', '--shown')).toBe('plugins approve: --shown needs a value');
    expect(USAGE).toContain('ask-marcel plugins approve <name> [<name>]... [--shown <fingerprint>] [--workspace <folder>]');
  });
});
