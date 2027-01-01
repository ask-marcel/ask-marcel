import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...parts: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...parts), 'utf8');
const update = textOf('references', 'update.md');
const back = textOf('references', 'old-version.md');

describe('the old version after an update', () => {
  it('goes only after a run that reached Microsoft 365: on the old copy, a run can work with no connection', () => {
    expect(update).toContain('This run must also have reached Microsoft 365: `ok` of `<collect-file>` is true, and `changes` gave no `failedSources`.');
    expect(update).toContain('Then ask nothing: a later run asks.');
  });

  it('is never an empty folder, or one without a program: the next update would delete the version that works', () => {
    const rule = 'Without a program in `ask-marcel-old/ask-marcel/bin/`, it is no old version and never counts as one';

    expect(update).toContain(rule);
    expect(update.indexOf(rule)).toBeLessThan(update.indexOf('Is one there: keep it'));
  });

  it('comes back in this order: look, hold, tell, change places, look, delete the empty folder, start, tell', () => {
    const order = [
      '1. Look that `SKILL.md`, `VERSION.json` and the program are in',
      '3. Run `background-job --hold`',
      'use the program in `ask-marcel-old/ask-marcel/bin/`',
      'before you move anything, tell the owner, with the full paths',
      '5. Make a new empty folder `ask-marcel-aside/`',
      '6. Look that the three parts',
      '7. Look that `ask-marcel-old/` is empty or has only `KEEP`, and only then delete it',
      '8. Run `paths`',
      '9. Say which version is in the skills folder now',
    ].map((words) => back.indexOf(words));

    expect(order).not.toContain(-1);
    expect(order).toEqual(order.toSorted((one, other) => one - other));
    expect(back).toContain('do this only on the order of the owner');
    expect(back).toContain('Run no other command of it there');
    expect(back).toContain('never delete or overwrite the one that is there');
    // The texts of the old version do not know the folder, so a later session cannot offer it.
    expect(back).toContain('When the old one works, you can ask me to delete this folder.');
    expect(back).toContain('2. Finish each undo first, while the new program still runs');
  });

  it('a stop deletes nothing, and the owner hears which version he has and if the background update is off', () => {
    expect(back).toContain('do "When it does not work" below, and stop. Never do step 7 then.');
    const stop = back.split('\n## When it does not work\n', 2)[1] ?? '';
    expect(stop).toContain('When it crashes, the background update stays off: say that.');
    expect(stop).toContain('Tell the owner which version is in the skills folder now, and the full path of the other one.');
  });

  it('is found from the skill, from the page on updates, and from the start of a run whose program crashes', () => {
    expect(textOf('SKILL.md')).toContain('| **An install**, update, old version back, no program. |');
    expect(update).toContain('the new version does not work:** `old-version.md`.');
    expect(textOf('INSTRUCTIONS.md')).toContain('Does the program crash at its start: `references/old-version.md`.');
  });

  it('a version that was put aside goes too when Ask Marcel is removed', () => {
    expect(textOf('references', 'background.md')).toContain('`ask-marcel-old/` beside it and each `ask-marcel-aside*/`');
  });
});

it('a run with no connection compares no draft: the copy is older than the drafts', () => {
  expect(textOf('INSTRUCTIONS.md')).toContain('or `collect` reached no Microsoft 365, skip path 2');
  expect(textOf('references', 'learn-loop.md')).toContain('With `ok: false`, or `Mailbox` in `failedSources`, the copy is old: run no `diff`.');
});
