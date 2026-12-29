import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// People say yes to the background update because of these words. ask-marcel-office-sync puts slides of a mail into the OneDrive of the
// user to make a PDF, so "changes nothing in Microsoft 365" was not true.
const ROOT = path.join(import.meta.dir, '..', '..', '..');
const textOf = (...parts: ReadonlyArray<string>): string => readFileSync(path.join(ROOT, ...parts), 'utf8');
const page = textOf('skills', 'ask-marcel', 'references', 'background.md');

it('the question on the background update names the copy in OneDrive, and the page says that it can stay', () => {
  const asked = page.split('Ask, with the hours of the owner:', 2)[1]?.split('Options:', 1)[0] ?? '';

  expect(asked).toContain('For slides in a mail, it puts a copy in your OneDrive for a short time.');
  expect(page).toContain('When that delete fails, the copy can stay there.');
  expect(page).not.toContain('nothing in Microsoft 365');
});
