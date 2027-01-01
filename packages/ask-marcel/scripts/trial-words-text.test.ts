import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const textOf = (name: string): string => readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'references', name), 'utf8');

it('the question on damaged open work tells no backup from one that cannot be read, and where a zip goes', () => {
  const text = textOf('start-check.md');

  expect(text).toContain('With files in `backupsUnread` and no `backup`, say "no backup that I can read" and name them.');
  expect(text).toContain('make the folder `<workspace>/backups/` when it is not there');
  expect(text).toContain('put it into <full path of this folder> and start me again');
  expect(text).toContain(
    'Items that you closed before the last plan do not come back, so it can be fewer than were lost. One that you closed after it can come back: I name it, and you tell me.'
  );
});

it('the deadlines of old items are asked for one time in a run, and an unknown chat is left out', () => {
  expect(textOf('store-setup.md')).toContain('Once in a run: the next run asks for others (`noDeadlineLeft`).');
  expect(textOf('plan-commands.md')).toContain('Leave out an unknown `chat`, never null.');
});
