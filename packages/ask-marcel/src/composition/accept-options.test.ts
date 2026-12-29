import { expect, it } from 'bun:test';
import { parseOptions } from './options.ts';

const read = (...argv: ReadonlyArray<string>): unknown => {
  const parsed = parseOptions(argv, 'C:/here');
  return parsed.ok ? parsed.value : (parsed.error.message.split('\n', 1)[0] ?? '');
};

it('check --accept names each file whose size the owner accepts', () => {
  expect(read('check', '--accept', 'feedback.md', '--accept', 'plugins/tickets.md')).toMatchObject({ command: 'check', accept: ['feedback.md', 'plugins/tickets.md'] });
  expect(read('check')).not.toHaveProperty('accept');
  expect(read('check', '--accept')).toBe('check: --accept needs a value');
  expect(read('check', '--accept', '--store', 'x')).toBe('check: --accept needs a value');
});
