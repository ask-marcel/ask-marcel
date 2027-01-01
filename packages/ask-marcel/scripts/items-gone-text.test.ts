import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const page = readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'references', 'start-check.md'), 'utf8');

it('a missing file of open work is asked about, and never begins again by itself', () => {
  const [, part = ''] = page.split('### When the file is not there, or a folder is in its place\n', 2);
  const own = part.split('\n## ', 1)[0] ?? '';

  for (const words of [
    'Never begin with an empty list by yourself.',
    'after his clear yes: to a new name beside it, never delete it',
    '"Take the list of <day>": `--apply`',
    'parts on the backup',
  ])
    expect(own).toContain(words);
  expect(page).toContain('or it is not there although this folder had open work');
});
