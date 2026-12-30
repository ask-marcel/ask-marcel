import { expect, it } from 'bun:test';
import { parseOptions, USAGE } from './options.ts';

it('collect --unattended says that nobody is there', () => {
  const plain = parseOptions(['collect', '--workspace', 'C:/work'], 'C:/here');
  const alone = parseOptions(['collect', '--workspace', 'C:/work', '--unattended'], 'C:/here');

  if (!plain.ok || !alone.ok) throw new Error('not parsed');
  expect(plain.value).not.toHaveProperty('isUnattended');
  expect(alone.value).toEqual({ ...plain.value, isUnattended: true } as typeof alone.value);
  expect(USAGE).toContain('[--complete] [--unattended]');
});
