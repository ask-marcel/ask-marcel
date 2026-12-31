import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const textOf = (file: string): string => readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', file), 'utf8').replaceAll('\r\n', '\n');
const [run, checks, help] = [textOf('INSTRUCTIONS.md'), textOf('references/checks.md'), textOf('references/write-help.md')];

it('a new day with nothing new leads to the plan of today, with no new reading and no question in phase 1', () => {
  const [, part = ''] = checks.split('\n## 7. A new day with nothing new\n', 2);

  expect(run).toContain('With `dueItems`: `references/checks.md`, section 7.');
  expect(textOf('references/commands.md')).toContain('`dueItems`');
  expect(part).toContain('never say that something changed or came in');
  expect(part).toContain('Skip steps 4 to 9');
  expect(part).toContain('In phase 1, the closing message says the same and asks nothing.');
});

it('the dates of a task that did not come are tried again before the owner must look', () => {
  expect(help).toContain('For the dates, run it again at once, one time: it tries only the lines that are not done. Never send the owner to To Do before that.');
});
