import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dir, '..', '..', '..');
const textOf = (file: string): string => readFileSync(path.join(ROOT, file), 'utf8');

it('the agent knows the field with the skipped starts', () => {
  expect(textOf('skills/ask-marcel/references/background.md')).toContain('- `skipped`: starts of the last day with no update, each with its reason.');
});
