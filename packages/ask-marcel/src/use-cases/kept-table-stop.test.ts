import { describe, expect, it } from 'bun:test';
import type { Files } from './ports/files.ts';
import type { RowBook } from '../domain/row-book.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { add, afterOwner, bookOn, fillAll, FILE, JANE, namesIn, ownIn, PEOPLE, ROBIN, HOME, run, saved, STATE, textIn } from '../test-helpers/table-world.ts';
import type { TableChange } from './kept-table.ts';
import { updateTable } from './kept-table.ts';
import type { StepError } from './ports/step-error.ts';
import type { Result } from '../domain/result.ts';

const FILL = { Role: 'client', Title: 'Manager' };
const KIM = { Name: 'Kim Sample', Addresses: 'kim@contoso.example' };
const STOPS = [
  ['before the table', { [FILE]: 0 }],
  ['after the table', { [STATE]: 1 }],
] as const;

// The owner saves the table right after each of the first `times` writes of the state.
const withSaves = (files: FilesFake, times: number): Files => {
  const saves: string[] = [];
  return {
    ...files,
    writeText: async (path, text) => {
      const written = await files.writeText(path, text);
      if (path === STATE && saves.length < times) {
        const table = await files.readText(FILE);
        saves.push('save');
        await files.writeText(FILE, `${table.ok ? table.value : ''}\nWord ${saves.length}\n`);
      }
      return written;
    },
  };
};
const runWith = async (files: Files): Promise<Result<TableChange, StepError>> => updateTable({ files, home: HOME, spec: PEOPLE }, (book) => fillAll(book, FILL));

// The program is about to empty one cell, to write two others, and to add a person.
const FROM = { ...ROBIN, Title: 'Engineer' };
const about = (book: RowBook): RowBook => add(fillAll(book, { Role: '', Company: 'Northwind Ltd', Title: 'Head' }), KIM);

describe('a stop in the middle of a write', () => {
  it.each(STOPS)('%s: no word of the program counts as the owner’s, and the next run ends the work', async (_name, failWriteAfter) => {
    const files = await afterOwner(undefined, undefined, { failWriteAfter });
    expect(await run(files, (book) => fillAll(add(book, KIM), FILL))).toMatchObject({ ok: false, error: { step: 'people', cause: 'write-failed' } });
    const later = await saved(files);
    const { rows, gone } = await bookOn(later);

    expect(rows.flatMap((row) => ownIn(row))).toEqual([]);
    expect(gone).toEqual([]);
    expect(textIn(later, STATE)).not.toContain('"next"');
  });

  it.each(STOPS)('%s, then the owner takes out a row that the program changed and corrects another: both hold', async (_name, failWriteAfter) => {
    const files = await afterOwner(undefined, undefined, { failWriteAfter });
    await run(files, (book) => fillAll(book, FILL));
    const later = await saved(files, (text) => text.replace(/^\| 1 .*\n/m, '').replace('Jane Doe', 'Jane Roe'));
    const { rows, gone } = await bookOn(later);

    expect(namesIn({ rows, gone, top: 0 })).toEqual(['Jane Roe']);
    expect(ownIn(rows[0])).toEqual(['Name']);
    expect(gone).toEqual(['robin@northwind.example']);
  });

  it.each(STOPS)('%s, while the program takes out a row: this does not count as taken out by the owner', async (_name, failWriteAfter) => {
    const files = await afterOwner(undefined, undefined, { failWriteAfter });
    await run(files, (book) => ({ ...book, rows: book.rows.filter(({ nr }) => nr !== 1) }));

    const { gone } = await bookOn(await saved(files));

    expect(gone).toEqual([]);
  });

  it('after the table, then the owner takes out the new row: it stays out', async () => {
    const files = await afterOwner(undefined, [ROBIN], { failWriteAfter: { [STATE]: 1 } });
    await run(files, (book) => add(book, JANE, KIM));
    const later = await saved(files, (text) => text.replace(/^\| 3 .*\n/m, ''));

    expect(await bookOn(later)).toMatchObject({ gone: ['kim@contoso.example'], top: 3 });
  });

  it.each([
    ['empties a cell that the program was about to empty', (text: string) => text.replace('| supplier (guess) |', '| |'), ['Role']],
    ['writes one of the texts that were about to come', (text: string) => text.replace('| Northwind |', '| Northwind Ltd |'), []],
  ])('before the table, then the owner %s: the other words stay the program’s, and nobody counts as taken out', async (_name, change, own) => {
    const files = await afterOwner(undefined, [FROM], { failWriteAfter: { [FILE]: 0 } });
    await run(files, about);
    const { rows, gone } = await bookOn(await saved(files, change));

    expect(rows.map((row) => ownIn(row))).toEqual([own]);
    expect(gone).toEqual([]);
  });

  it('after the table, then the owner puts back most of the old texts: a text that came still counts as the program’s', async () => {
    const files = await afterOwner(undefined, [{ ...FROM, About: 'ink' }], { failWriteAfter: { [STATE]: 1 } });
    await run(files, (book) => fillAll(about(book), { About: 'paper' }));
    const later = await saved(files, (text) =>
      text
        .replace('| Northwind Ltd |', '| Northwind |')
        .replace('| Head |', '| Engineer |')
        .replace(/^\| 2 .*\n/m, '')
    );
    const { rows } = await bookOn(later);

    // Nobody can tell who emptied the role: the cell counts as the owner's, and stays empty.
    expect(ownIn(rows[0])).toEqual(['Role']);
  });

  it('at the first step: nothing is changed', async () => {
    const files = await afterOwner(undefined, undefined, { failWriteAt: [STATE] });

    expect(await run(files, (book) => fillAll(book, FILL))).toMatchObject({ ok: false, error: { cause: 'write-failed' } });
    expect(files.written).toEqual({});
  });

  it('tells when the state cannot follow the owner', async () => {
    const files = await afterOwner((text) => text.replace('Buyer', 'Cook'), undefined, { failWriteAt: [STATE] });

    expect(await run(files)).toMatchObject({ ok: false, error: { cause: 'write-failed' } });
  });

  it.each([FILE, STATE])('nothing is written when %s cannot be read', async (path) => {
    const files = await afterOwner(undefined, undefined, { failReadAt: [path] });

    expect(await run(files, (book) => fillAll(book, FILL))).toMatchObject({ ok: false, error: { step: 'people', cause: 'read-failed' } });
    expect(files.written).toEqual({});
  });
});

describe('a save of the owner while the program works', () => {
  it('is not written over: the program begins again', async () => {
    const files = await afterOwner();

    expect(await runWith(withSaves(files, 2))).toMatchObject({ ok: true, value: { changed: true } });
    expect(textIn(files, FILE)).toEndWith('| client | Manager |  |  |  | yes |\n\nWord 1\n\nWord 2\n');
  });

  it('three times: the program gives up for this run, and changes nothing in the table', async () => {
    const files = await afterOwner();
    const message = `${FILE} changed 3 times while the program worked. Nothing is changed in it: the next run tries again`;

    expect(await runWith(withSaves(files, 3))).toEqual({ ok: false, error: { step: 'people', cause: 'busy', message } });
    expect(textIn(files, FILE)).toEndWith('| Buyer |  |  |  | yes |\n\nWord 1\n\nWord 2\n\nWord 3\n');
    const { rows } = await bookOn(await saved(files));
    expect(rows.flatMap((row) => ownIn(row))).toEqual([]);
  });
});
