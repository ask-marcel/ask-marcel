import { expect, it } from 'bun:test';
import { HOME } from '../test-helpers/backup-world.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { IN_ZIP, restore, restoreWorld, zipOf } from '../test-helpers/restore-world.ts';
import { add, FILE, JANE, ownIn, PEOPLE, ROBIN, run, textIn } from '../test-helpers/table-world.ts';
import { updateTable } from './kept-table.ts';

// The zip has no state of the tables. With the state of another time, the program would take rows for its own and drop them.
it('no person of a restored table is lost at the next update, and each row counts as written by the owner', async () => {
  const first = createFilesFake();
  await run(first, (book) => add(book, ROBIN, JANE));
  const table = textIn(first, FILE);
  const state = textIn(first, FILE.replace('memory/people.md', 'people-state.json'));
  const world = restoreWorld({ texts: { [`${HOME}/people-state.json`]: state } }, {}, zipOf({ ...IN_ZIP, 'memory/people.md': table }));
  await restore(world);

  const updated = await updateTable({ files: world.disk.files, home: HOME, spec: PEOPLE }, (book) => ({ ...book, rows: book.rows.filter((row) => ownIn(row).length > 0) }));

  expect(state).toContain('robin@northwind.example');
  expect(updated).toMatchObject({ ok: true, value: { book: { rows: [{ cells: ROBIN }, { cells: JANE }] } } });
  expect(world.disk.text(`${HOME}/memory/people.md`)).toContain('robin@northwind.example');
});
