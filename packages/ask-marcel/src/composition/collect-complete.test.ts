import { expect, it } from 'bun:test';
import { parseOptions, USAGE } from './options.ts';

it('collect --complete asks for each source, also when the copy is fresh', () => {
  const plain = parseOptions(['collect', '--workspace', 'C:/work'], 'C:/here');
  const complete = parseOptions(['collect', '--workspace', 'C:/work', '--complete'], 'C:/here');

  if (!plain.ok || !complete.ok) throw new Error('not parsed');
  expect(plain.value).not.toHaveProperty('isComplete');
  expect(complete.value).toEqual({ ...plain.value, isComplete: true } as typeof complete.value);
  expect(USAGE).toContain('collect [--workspace <folder>] [--store <folder>] [--out <file>] [--complete]');
});
