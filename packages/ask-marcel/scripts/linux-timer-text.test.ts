import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dir, '..', '..', '..');
const textOf = (file: string): string => readFileSync(path.join(ROOT, file), 'utf8');

const guide = textOf('skills/ask-marcel/references/background.md');

it('the guide says that nothing starts on Linux before the sign-in, and changes the computer only after a yes', () => {
  expect(guide).toContain('On Linux, nothing starts before the owner signs in to the computer.');
  expect(guide).toContain('`loginctl enable-linger` changes that, also for his other jobs: offer it, and run it only after his yes.');
  expect(textOf('docs/background-update.md')).toContain('on Linux too, the first update of a day comes only after you signed in to the computer');
});
