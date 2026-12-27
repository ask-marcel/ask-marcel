import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// In phase 1 nobody is there: the start check shows nothing, asks nothing, and loses no news of the owner.

const page = readFileSync(path.join(import.meta.dirname, '..', '..', '..', 'skills', 'ask-marcel', 'references', 'start-check.md'), 'utf8');
const lineOf = (start: string): string => page.split('\n').find((line) => line.startsWith(start)) ?? '';

describe('the start check with nobody there', () => {
  it('keeps the news of the renamed folder until the owner saw it', () => {
    const line = lineOf('- `moved`:');

    expect(line).toContain('Never delete it before the owner saw them.');
    expect(line).toContain('In phase 1, only write it in `questions.md`. The file stays: phase 2 shows the news, then deletes it.');
  });

  it('writes a plugin that is not valid in the plan, and leaves the question for phase 2', () => {
    expect(lineOf('- `invalidPlugins`:')).toContain(
      'In phase 1, ask nothing and change no file: write each file and its reason in "Need to know" of the plan, and the question in `questions.md` for phase 2.'
    );
  });
});
