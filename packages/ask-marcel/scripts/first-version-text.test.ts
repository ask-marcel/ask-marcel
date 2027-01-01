import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');

it('the first version of the plan, with the urgent items only, chooses no rows: `plan` would refuse them', () => {
  const main = readFileSync(path.join(SKILL, 'INSTRUCTIONS.md'), 'utf8');

  expect(main).toContain('at once with the urgent items (`references/plan-commands.md`), with no `firstPage`: step 10 chooses its rows.');
  expect(main).toMatch(/\n### 10\. [^#]*choose the rows of the first page \(`firstPage`\)/);
  expect(readFileSync(path.join(SKILL, 'references', 'commands.md'), 'utf8')).toContain('`deadlinesWithNoRow`: these items have a near deadline');
});
