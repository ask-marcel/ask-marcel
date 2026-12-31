import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const RUN = readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'INSTRUCTIONS.md'), 'utf8');

it('phase 2 looks at the sign-in before it collects again, so no window opens without a word', () => {
  const phase2 = RUN.slice(RUN.indexOf('**Phase 2**'));

  expect(phase2).toContain('ended more than 4 hours ago, do the sign-in check of step 1, then step 2, step 3');
});
