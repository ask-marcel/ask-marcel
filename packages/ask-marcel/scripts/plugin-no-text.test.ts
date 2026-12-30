import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const PAGE = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'references', 'plugins.md');

it('the page on plugins keeps only a clear no of the owner, and says how a yes comes after it', () => {
  const text = readFileSync(PAGE, 'utf8');

  expect(text).toContain('**A clear no of the owner:** `plugins --refuse <name> --shown <fingerprint>`.');
  expect(text).toContain('Silence or "later" is no such no.');
  expect(text).toContain('A later yes works as above.');
});
