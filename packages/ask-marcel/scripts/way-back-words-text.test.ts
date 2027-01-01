import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseOptions } from '../src/composition/options.ts';

const textOf = (...parts: ReadonlyArray<string>): string => readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', ...parts), 'utf8');
const update = textOf('references', 'update.md');
const back = textOf('references', 'old-version.md');
const stepOf = (n: number): string => back.split('\n').find((line) => line.startsWith(`${n}. `)) ?? '';

it('one library that always fails does not stop the question on the old version: only the mailbox counts', () => {
  expect(update).toContain('In that list, only the name `Mailbox` counts here: with only other names, such as one library that always fails, ask all the same.');
});

it('an old version with a cut program never counts as one: it must print its number', () => {
  expect(update).toContain('start it with `--version`, and with nothing else');
  expect(update).toContain('It must print the number of its `VERSION.json`.');
  expect(update.indexOf('start it with `--version`')).toBeLessThan(update.indexOf('Is one there: keep it'));
  expect(stepOf(1)).toContain('Start that program with `--version`');
  expect(stepOf(1)).toContain('it must print the number of its `VERSION.json`.');
  expect(stepOf(3)).toContain('only this one and `--version`');
});

// The word comes from the text and goes to the program: a word that no program knows would make each good old version count as broken.
it('the word that starts an old program is one that the program knows, and it prints the version', () => {
  const words = [update, back].flatMap((text) => Array.from(text.matchAll(/(?:start it with|Start that program with|only this one and) `([^`]+)`/g), ([, word = '']) => word));

  expect(words).toHaveLength(3);
  for (const word of words) expect(parseOptions([word], '/work')).toEqual({ ok: true, value: { command: 'version' } });
  expect(parseOptions(['version'], '/work')).toMatchObject({ ok: false });
});

it('after an update, the owner hears where the way back goes, and when the background update starts again', () => {
  expect(update).toContain('Tell the owner that the way back goes to this one, with its number.');
  expect(update).toContain('the background update, when it was on, starts again at that run');
});

it('the way back: a fixed question on what to take back, the wait at the move, and what to try after a failure', () => {
  expect(stepOf(2)).toContain('Options: "No, take nothing back", "Yes, show me the list".');
  expect(stepOf(5)).toContain('Does a move fail: wait one minute, and try it one more time.');
  const stop = back.split('\n## When it does not work\n', 2)[1] ?? '';
  expect(stop).toContain('the two places that you named before the change do not count any more');
  expect(stop).toContain('Then say what he can try next');
  expect(textOf('SKILL.md')).toContain('Back: `references/old-version.md`');
});
