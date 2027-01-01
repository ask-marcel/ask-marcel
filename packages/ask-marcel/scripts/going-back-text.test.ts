import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...parts: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...parts), 'utf8');
const update = textOf('references', 'update.md');
const [before = '', back = ''] = update.split('### Put the old version back\n', 2);

describe('the old version after an update', () => {
  it('goes only after a run that reached Microsoft 365: on the old copy, a run can work with no connection', () => {
    expect(before).toContain('This run must also have reached Microsoft 365: `ok` of `<collect-file>` is true, and `changes` gave no `failedSources`.');
    expect(before).toContain('Then ask nothing: a later run asks.');
  });

  it('is never an empty folder, or one without a program: the next update would delete the version that works', () => {
    const rule = 'Without a program in `ask-marcel-old/ask-marcel/bin/`, it is no old version and never counts as one';

    expect(before).toContain(rule);
    expect(before.indexOf(rule)).toBeLessThan(before.indexOf('Is one there: keep it'));
  });

  it('comes back in this order: look, hold, change places, look, delete the empty folder, start, new session', () => {
    const order = [
      '1. Look that `SKILL.md`, `VERSION.json` and the program are in',
      '2. Run `background-job --hold`',
      'use the program in `ask-marcel-old/ask-marcel/bin/`',
      '3. Move `ask-marcel/` out of the skills folder',
      'move both back to where they were',
      '4. Look at the three parts',
      '5. Delete `ask-marcel-old/`',
      '6. Run `paths`',
      '7. Say which version is there now',
    ].map((words) => back.indexOf(words));

    expect(order).not.toContain(-1);
    expect(order).toEqual(order.toSorted((one, other) => one - other));
    expect(back).toContain('do this only on the order of the owner');
    expect(back).toContain('Run no other command of it there');
  });

  it('is found from the skill, and from the start of a run whose program crashes', () => {
    expect(textOf('SKILL.md')).toContain('| **An install**, update, old version back, no program. |');
    expect(textOf('INSTRUCTIONS.md')).toContain('Does the program crash at its start: `references/update.md`, section 6.');
  });
});

it('a run with no connection compares no draft: the copy is older than the drafts', () => {
  expect(textOf('INSTRUCTIONS.md')).toContain('or `collect` reached no Microsoft 365, skip path 2');
  expect(textOf('references', 'learn-loop.md')).toContain('With `ok: false`, or `Mailbox` in `failedSources`, the copy is old: run no `diff`.');
});
