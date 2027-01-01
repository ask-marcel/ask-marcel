import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const textOf = (name: string): string => readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'references', name), 'utf8');
const back = textOf('old-version.md');

it('an old version is whole with its program, SKILL.md and VERSION.json, for an update and for the way back', () => {
  const update = textOf('update.md');
  const rule = 'The same without `SKILL.md` or `VERSION.json` in `ask-marcel-old/ask-marcel/`.';

  expect(back).toContain('1. Look that `SKILL.md`, `VERSION.json` and the program are in `ask-marcel-old/ask-marcel/`.');
  expect(update).toContain(rule);
  expect(update.indexOf(rule)).toBeLessThan(update.indexOf('Is one there: keep it'));
});

it('on the way back, the old program must run before a folder is deleted', () => {
  const [look = '', start = ''] = ['6. ', '8. '].map((step) => back.split('\n').find((line) => line.startsWith(step)) ?? '');

  expect(look).toContain('run `paths` with the program there');
  expect(look).toContain('does `paths` fail');
  expect(look).toContain('do "When it does not work" below, and stop.');
  expect(start).toContain('Does it fail: do "When it does not work" below, and stop.');
  expect(back).toContain('(make this folder again when it is gone)');
});

it('a folder with a version that was put aside stays when the owner has something else in it', () => {
  expect(textOf('background.md')).toContain('Is anything but `ask-marcel/` in an `ask-marcel-aside*/`? Leave that folder, and name it.');
});
