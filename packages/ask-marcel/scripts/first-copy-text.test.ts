import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// What the owner hears about how far back his copy goes.
const setUp = readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'references', 'store-setup.md'), 'utf8');

it('a copy that was there before the first run is not called a copy of 3 days', () => {
  expect(setUp).toContain('With a copy older than this run, leave out its first sentence, and say that the copy was there already.');
});

it('a new size limit says that it holds for later sources too', () => {
  expect(setUp).toContain('and that a source added later goes back only `<n>` days too.');
});
