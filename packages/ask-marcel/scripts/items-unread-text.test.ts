import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...file: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...file), 'utf8');

it('open work that cannot be read stops the run at the start, by the page that says what to tell the owner', () => {
  expect(textOf('INSTRUCTIONS.md')).toContain('- `itemsUnread`: `references/start-check.md`.');
  const line = textOf('references', 'start-check.md')
    .split('\n')
    .find((one) => one.startsWith('- `itemsUnread`: '));
  expect(line).toContain('stop before step 2');
  expect(line).toContain('Never write or delete `items.json` yourself.');
  expect(line).toContain('`references/backup.md`, only after his yes');
});
