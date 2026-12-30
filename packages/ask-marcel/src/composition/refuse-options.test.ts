import { expect, it } from 'bun:test';
import { parseOptions, USAGE } from './options.ts';

const read = (...argv: ReadonlyArray<string>): unknown => {
  const parsed = parseOptions(argv, 'C:/work');
  return parsed.ok ? parsed.value : parsed.error.message.split('\n', 1)[0];
};

it('plugins --refuse takes the name and the fingerprint of the text that the owner saw', () => {
  expect(read('plugins', '--refuse', 'orders', '--shown', 'abc')).toEqual({ command: 'plugins-refuse', pluginsFolder: 'C:/work/.marcel/plugins', name: 'orders', shown: 'abc' });
  expect(USAGE).toContain('[--refuse <name> --shown <fingerprint>]');
});

it('a no with no fingerprint, a fingerprint with no name, and two orders in one are refused', () => {
  const needs = 'plugins --refuse <name> needs --shown <fingerprint>, and --shown needs --refuse';

  expect(read('plugins', '--refuse', 'orders')).toBe(needs);
  expect(read('plugins', '--shown', 'abc')).toBe(needs);
  for (const other of ['--draft', '--catalog']) {
    expect(read('plugins', '--refuse', 'orders', '--shown', 'abc', other, 'x')).toBe('plugins --refuse and --shown go with no --draft and no --catalog');
  }
});
