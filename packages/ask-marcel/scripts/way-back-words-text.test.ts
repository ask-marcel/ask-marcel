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
  const words = [update, back].flatMap((text) =>
    Array.from(text.matchAll(/(?:start it with|start the new program with|Start that program with|only this one and) `([^`]+)`/g), ([, word = '']) => word)
  );

  expect(words).toHaveLength(4);
  for (const word of words) expect(parseOptions([word], '/work')).toEqual({ ok: true, value: { command: 'version' } });
  expect(parseOptions(['version'], '/work')).toMatchObject({ ok: false });
});

it('after an update, the owner hears where the way back goes, and when the background update starts again', () => {
  expect(update).toContain('Tell the owner that the way back goes to this one, with its number.');
  expect(update).toContain('the background update, when it was on, starts again at that run');
});

it('the new version must print its number before the version that worked until then is moved or deleted', () => {
  const look = update.indexOf('Then start the new program with `--version`, and with nothing else: it must print the number of its `VERSION.json`');

  expect(look).toBeGreaterThan(update.indexOf('3. Move `<new>/ask-marcel` into the skills folder.'));
  for (const later of ['If the new place is good', 'move `<new>/old` there with this name', 'delete `<new>` with the old folder in it'])
    expect(update.indexOf(later)).toBeGreaterThan(look);
  expect(update).toContain('do as when step 3 fails: the version that worked until now is still in `<new>/old/`');
});

it('a Mac that blocks the first start does not count as a new version that does not work', () => {
  const blocked = update.indexOf('"Permission denied", or a Mac that blocks it, is no fault of the program: do the lines "Linux, Mac" and "Mac" of `INSTALL.md`, "Both cases"');
  const install = textOf('INSTALL.md');

  expect(blocked).toBeGreaterThan(update.indexOf('Then start the new program with `--version`'));
  expect(blocked).toBeLessThan(update.indexOf('the version that worked until now is still in `<new>/old/`'));
  for (const held of ['## Both cases', '| Linux, Mac | `chmod +x', '| Mac | macOS can block it']) expect(install).toContain(held);
});

it('a new session finds the batch of an undo', () => {
  expect(textOf('references', 'writes.md')).toContain('Then, with no id, or for the plan: `write-help.md`, section 3.');
  expect(textOf('references', 'write-help.md')).toContain('each `<workspace>/.marcel/writes/<id>.json` is a batch');
});

it('a new session finds the undo, and after it the plan does not propose the same move again', () => {
  expect(textOf('SKILL.md')).toContain('Undo a write: `references/writes.md`');
  const help = textOf('references', 'write-help.md');
  expect(help).toContain('take each thread that came back out of `moves` and put it in `stay`, with the reason "you took it back"');
  expect(help).toContain('Take one of `otherMoves` out, and put it nowhere');
});

it('an item in the list and in the last plan takes what the plan shows, when the plan is the newer one', () => {
  const text = textOf('references', 'start-check.md');
  expect(text).toContain('The plan is newer only when the time at "Updated" in its head is after `lastList.at`. Never take "Made"');
  expect(text).toContain('give the item with an `update` the title, the date and the kind that the plan shows. The title is without the words of the deadline and the links.');
  expect(text).toContain('With an older plan, only the list counts');
  expect(text).toContain('With `lastList: null` there is no list, so the plan counts');
  // The head of a plan really has both words.
  expect(readFileSync(path.join(import.meta.dir, '..', 'src', 'domain', 'plan-view.ts'), 'utf8')).toMatch(/`- Made: .* · Updated: \*\*/);
});

it('the way back: a fixed question on what to take back, the wait at the move, and what to try after a failure', () => {
  expect(stepOf(2)).toContain('Options: "No, take nothing back", "Yes, show me the list".');
  expect(stepOf(5)).toContain('Does a move fail: wait one minute, and try it one more time.');
  const stop = back.split('\n## When it does not work\n', 2)[1] ?? '';
  expect(stop).toContain('the two places that you named before the change do not count any more');
  expect(stop).toContain('Then say what he can try next');
  expect(textOf('SKILL.md')).toContain('Back: `references/old-version.md`');
});
