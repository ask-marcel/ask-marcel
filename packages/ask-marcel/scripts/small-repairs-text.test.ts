import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const textOf = (page: string): string => readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'references', page), 'utf8');

it('a close with no plan puts the news into the items first', () => {
  expect(textOf('receipt.md')).toContain('**First put each open point of the news into `items`**');
  expect(textOf('commands.md')).toContain('The news then counts as read, so put it into `items` first');
});

it('a copy of a new place that stopped goes on by itself, and a site that nobody chose is not a no', () => {
  const page = textOf('new-places.md');
  expect(page).toContain('The next complete updates go on with the place by themselves');
  expect(page).toContain('not because `check` is silent');
  expect(page).toContain('`new-places`, `store-setup` and `check` are permitted');
  expect(page).toContain('A site that you showed and he did not choose is not a no: do nothing.');
  expect(page).toContain('When the owner speaks of new teams or sites, section 3 holds, at any time.');
  expect(textOf('one-question.md')).toContain('For new places: `new-places.md`.');
});

it('a restore says which plugins stay, and which mail no run looks at', () => {
  expect(textOf('backup.md')).toContain('A plugin that is here and not in the backup stays as it is: one that is on stays on.');
  expect(textOf('backup.md')).toContain('say the gap again, with its days');
  expect(textOf('store-setup.md')).toContain('After a restore, the digest says what mail this run can miss');
});
