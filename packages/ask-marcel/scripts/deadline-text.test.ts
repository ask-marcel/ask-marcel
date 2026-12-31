import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// The program can sort only by a deadline that the agent wrote in its field, so the texts must ask for it.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...file: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...file), 'utf8').replaceAll('\r\n', '\n');

describe('the field `deadline` in the texts', () => {
  it('is in the table of the items file, also for a decision', () => {
    expect(textOf('references', 'plan-commands.md')).toContain(
      '| `deadline` | The last day that still helps, when a source names one, also for a decision or when over. `YYYY-MM-DD` or null. |'
    );
  });

  it('counts Monday on a Friday, and tells the owner of a deadline that changed', () => {
    const commands = textOf('references', 'plan-commands.md');
    expect(commands).toContain('On a Friday, Monday is tomorrow.');
    for (const field of ['`taskDue`', '`deadlineWas`', '`laterDeadline`']) expect(commands).toContain(field);
  });

  it('is asked of the triage, which reads the sources', () => {
    expect(textOf('agents', 'triage.md')).toContain('When a source names the last day for an item, write `deadline YYYY-MM-DD` in its line');
  });

  it('is given one time to the open items of an older version', () => {
    const afterUpdate = textOf('references', 'store-setup.md').split('\n## 6. The first run after a package update\n', 2)[1] ?? '';

    expect(afterUpdate).toContain('When `items` gives `noDeadlineYet`');
    expect(afterUpdate).toContain('its day, also when over, or null');
    expect(textOf('INSTRUCTIONS.md')).toContain('With `noDeadlineYet` in `items-open.json`: `references/store-setup.md`, section 6.');
  });
});
