import { expect, it } from 'bun:test';
import { parseOptions, USAGE } from './options.ts';

const read = (...flags: ReadonlyArray<string>): unknown => {
  const parsed = parseOptions(['items', ...flags], '/work');
  return parsed.ok ? parsed.value : parsed.error.message.split('\n', 1)[0];
};

it('a damaged item file is shown first, and what can be read is kept only with --apply', () => {
  const shown = { command: 'items-damaged', workspace: '/work', home: '/work/.marcel', store: '/work/.marcel/store', apply: false };

  expect(read('--damaged')).toEqual(shown);
  expect(read('--damaged', '--apply')).toEqual({ ...shown, apply: true });
  expect(USAGE).toContain('\n         (when items.json cannot be read: items --damaged [--apply])\n');
});

it('--apply alone, and --damaged with an operations file, are refused', () => {
  expect(read('--apply')).toBe('items --apply goes with --damaged only');
  expect(read('--damaged', '--input', 'a.json')).toBe('items takes --damaged or --input, not both');
  expect(read('--input', 'a.json')).toEqual({ command: 'items', home: '/work/.marcel', store: '/work/.marcel/store', inputFile: 'a.json' });
});
