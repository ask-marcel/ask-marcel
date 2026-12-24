import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const page = readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'references', 'store-setup.md'), 'utf8').replaceAll('\r\n', '\n');
const lineOf = (start: string): string => page.split('\n').find((line) => line.startsWith(start)) ?? '';

describe('the skill text on a set-up for older days that did not begin', () => {
  // A set-up that is refused writes the file again. A file deleted after that start would take the only trace away.
  it('offers it until the owner answered, and deletes the file before it starts the set-up', () => {
    const offer = lineOf('`setUpAgain`:');

    expect(offer).toContain('no run does it by itself');
    expect(offer).toContain('In phase 1, write only the offer and this file name in `questions.md`.');
    expect(offer).toContain('After his answer, first delete `.marcel/set-up-again.json`, then start it on a yes.');
  });

  it('gives it each source of the store, but not the people of an older copy', () => {
    expect(lineOf('The run does not offer more history.')).toContain('with the flags of each source of the store but never `--people`, and `--background`');
  });
});
