import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const textOf = (file: string): string => readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', file), 'utf8').replaceAll('\r\n', '\n');
const [run, checks, help] = [textOf('INSTRUCTIONS.md'), textOf('references/checks.md'), textOf('references/write-help.md')];

it('a new day with nothing new leads to the plan of today, with no new reading and no question in phase 1', () => {
  const [, part = ''] = checks.split('\n## 7. A new day with nothing new\n', 2);

  expect(run).toContain('With `dueItems`, or "A new day" in the digest: `references/checks.md`, section 7.');
  expect(textOf('references/commands.md')).toContain('`dueItems`');
  expect(part).toContain('never say that something changed or came in');
  expect(part).toContain('Skip steps 4 to 9');
  expect(part).toContain('Write `summary` new, from the open items.');
  expect(part).toContain('`plan` refuses such a sentence of the earlier plan one time');
  expect(part).toContain('a look into the live mail, a mail that was not in the copy, the word "new"');
  expect(part).toContain('Keep `cleanUp`, without the moves that are done');
  expect(part).toContain('ten at most, then how many more there are');
  expect(part).toContain('write each open `decision` item to `questions.md`');
  expect(part).toContain('In phase 1, the closing message says the same and asks nothing.');
});

it('open work that cannot be read is told in each run, with no plan and no close', () => {
  expect(checks).toContain('and stop: no plan, no `done`, no `<pending-file>`.');
  expect(checks).toContain('`references/backup.md`, only after his yes.');
  expect(checks).toContain('each later run looks again and says it again until the file can be read');
});

it('the dates of a task that did not come are tried again before the owner must look', () => {
  expect(help).toContain('For the dates, run it again at once, one time: it tries only the lines that are not done. Never send the owner to To Do before that.');
});
