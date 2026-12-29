import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const PAGE = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'references', 'plan-commands.md');

// In a trial with no such words, a small agent took the refused blocks out and made no items for them: the work was gone.
it('a refused plan needs no owner: the page says how a run with nobody there still gets a plan', () => {
  const page = readFileSync(PAGE, 'utf8');

  expect(page).toContain('take it out of `rows` and add an item with a `due`');
  expect(page).toContain('do not run `done`, and write no `<pending-file>`');
});

it('a phase 1 that stopped half-way gives no item two times', () => {
  const run = readFileSync(path.join(PAGE, '..', '..', 'INSTRUCTIONS.md'), 'utf8');

  expect(run).toContain('no phase 1 is open: do a full run. A phase 1 that stopped half-way leaves no such file: run `items` first, and add no item that is there already.');
});
