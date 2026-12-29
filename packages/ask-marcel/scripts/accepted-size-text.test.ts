import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const textOf = (file: string): string => readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'references', file), 'utf8');

it('the owner can keep a file over its limit, and only his answer to that question writes it', () => {
  const section = textOf('memory.md').split('\n## 6. Over the limit', 2)[1] ?? '';

  expect(section).toContain('the choice "Keep it as it is". Only after this answer, run `check --accept <file>`');
  expect(section).toContain('Over 48 KB, no yes counts for one file');
  expect(textOf('commands.md')).toContain('`--accept <file>`: the owner keeps the size of this file');
});
