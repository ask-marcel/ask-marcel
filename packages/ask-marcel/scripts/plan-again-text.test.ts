import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const textOf = (...parts: ReadonlyArray<string>): string => readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', ...parts), 'utf8');

it('after the batch, the run makes the plan again: the one before it says "proposed"', () => {
  expect(textOf('INSTRUCTIONS.md')).toContain('only on a yes to it run `write apply`, then `plan` again (`references/writes.md`, sections 1 and 8).');
  expect(textOf('references', 'writes.md')).toContain('**Then make the plan again.** In `plan-text.json`, correct each text that still says "proposed"');
});

it('an old plan text never takes the place of a newer plan after an undo', () => {
  expect(textOf('references', 'writes.md')).toContain('Then run `plan`. After an undo: `write-help.md`, section 3.');
  expect(textOf('references', 'write-help.md')).toContain('only when the batch is of the newest run, and on the day of that run. Else make no plan');
  expect(textOf('references', 'old-version.md')).toContain('and make no new plan');
});
