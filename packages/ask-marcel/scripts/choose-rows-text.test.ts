import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dir, '..', '..', '..');
const textOf = (file: string): string => readFileSync(path.join(ROOT, file), 'utf8');

it('the step that writes the plan names the first page, and what to do with the answer of the program', () => {
  const step = textOf('skills/ask-marcel/INSTRUCTIONS.md').split('### 10.', 2)[1]?.split('### 11.', 1)[0] ?? '';

  expect(step).toContain('In each plan, choose the rows of the first page (`firstPage`). When the answer gives `chooseRows`, do it.');
});
