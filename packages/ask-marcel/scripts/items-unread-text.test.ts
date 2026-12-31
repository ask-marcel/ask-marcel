import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...file: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...file), 'utf8');

it('open work that cannot be read stops the run at the start, by the page that says what to tell the owner', () => {
  expect(textOf('INSTRUCTIONS.md')).toContain('- `itemsUnread`: `references/start-check.md`.');
  expect(textOf('references', 'start-check.md')).toContain('Do the last part of `checks.md`, section 7, now, and stop before step 2.');
  expect(textOf('references', 'checks.md').split('\n## 7. ', 2)[1]).toContain('**The digest says that the open work cannot be read.**');
});
