import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const textOf = (file: string): string => readFileSync(path.join(import.meta.dir, '..', '..', '..', 'docs', file), 'utf8');

it.each([
  ['the three ways on with a damaged file', 'guide.md', 'asks: keep these, put a [backup](your-data.md#make-a-backup) back, or change nothing.'],
  ['the damaged file stays', 'guide.md', 'He never deletes the damaged file.'],
  ['a lost point can stay lost', 'guide.md', 'A point that stands in none of them does not come back.'],
  ['a kept point can be wrong', 'guide.md', 'Look at the points that he kept too: in rare cases, two of them can be mixed into one.'],
  ['one old version stays', 'new-versions.md', 'keeps one old version in the folder `ask-marcel-old`'],
  ['the version that was put aside stays', 'new-versions.md', 'The new version then stays in the folder `ask-marcel-aside`'],
])('the docs say it: %s', (_what, file, words) => {
  expect(textOf(file)).toContain(words);
});
