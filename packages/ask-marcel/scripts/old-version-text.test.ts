import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.join(import.meta.dir, '..', '..', '..');
const textOf = (file: string): string => readFileSync(path.join(ROOT, file), 'utf8');

const update = textOf('skills/ask-marcel/references/update.md');
const [swap = '', after = ''] = (update.split('## 5.', 2)[1] ?? '').split('## 6.', 2);

it('an update keeps the version before it, and never two', () => {
  expect(swap).toContain('move `<new>/old` there with this name');
  expect(swap).toContain('Is one there: keep it, because it made a full run and the version after it perhaps not.');
  expect(after).toContain('one version, never two');
});

it('the old version goes only after a full run with the new one and a yes', () => {
  expect(after).toContain('only when this run was a full run with its plan and `done` worked. Not in phase 1, and not when the file `KEEP` is in the folder.');
  expect(after).toContain('| No answer | Nothing. The next full run asks again. |');
  expect(after).toContain('When Windows says that a file is in use, say so, and the next run asks again.');
  expect(textOf('skills/ask-marcel/INSTRUCTIONS.md')).toContain('Is `ask-marcel-old/` beside the skills folder: section 6 of that file.');
});

it('who removes Ask Marcel removes the old version too', () => {
  expect(textOf('skills/ask-marcel/references/background.md')).toContain('`ask-marcel-old/` beside it');
  expect(textOf('docs/remove.md')).toContain('`ask-marcel-old`');
});
