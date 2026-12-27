import { describe, expect, it } from 'bun:test';
import { PEOPLE_HEAD } from '../domain/people-table.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { add, afterOwner, bookOn, fillAll, FILE, JANE, namesIn, ownIn, ROBIN, run, saved, STATE, textIn } from '../test-helpers/table-world.ts';

const GUESSES = { Company: 'Northwind Ltd', Role: 'client (guess)', Title: 'Manager', About: 'orders', Sure: 'yes' };

describe('the words of the owner in a memory table', () => {
  it('the program starts the table with its head and a number for each row, and then writes nothing more', async () => {
    const files = createFilesFake();

    expect(await run(files, (book) => add(book, ROBIN))).toMatchObject({ ok: true, value: { changed: true } });
    expect(textIn(files, FILE)).toBe(
      '# People\n\nThe close colleagues of the owner and the people from outside. At most 150 people and 24 KB. Ask Marcel keeps this file.\nYou can change, add or delete a line: Ask Marcel never writes over your words, and a person that you delete does not come back.\nOn a new line, leave Nr empty. Keep the names of the columns.\n\n| Nr | Name | Addresses | Company | Role | Title | Manager | About | Source | Sure |\n|:---|:---|:---|:---|:---|:---|:---|:---|:---|:---|\n| 1 | Robin Example | robin@northwind.example | Northwind | supplier (guess) |  |  |  |  | guess |\n'
    );
    expect(await run(files)).toMatchObject({ ok: true, value: { changed: false } });
  });

  it('makes no file when there is nobody', async () => {
    const files = createFilesFake();

    expect(await run(files)).toMatchObject({ ok: true, value: { changed: false } });
    expect(files.written[FILE]).toBeUndefined();
  });

  it.each([
    ['corrects', '| supplier |', 'supplier'],
    ['empties', '| |', ''],
  ])('a cell that the owner %s is never written over, and the other cells of the row stay of the program', async (_name, cell, kept) => {
    const files = await afterOwner((text) => text.replace('| supplier (guess) |', () => cell));
    await run(files, (book) => fillAll(book, GUESSES));
    const { rows } = await bookOn(files);
    const [robin, jane] = rows;

    expect(ownIn(robin)).toEqual(['Role']);
    expect(robin?.cells).toMatchObject({ Company: 'Northwind Ltd', Role: kept, Title: 'Manager' });
    expect(jane?.cells).toMatchObject({ Role: 'client (guess)' });
  });

  it.each([
    ['corrects', 'robin@north.example'],
    ['empties', ''],
    ['adds', 'robin@northwind.example; robin@home.example'],
  ])('a person whose address the owner %s stays the same person, also under the old address', async (_name, address) => {
    const files = await afterOwner((text) => text.replace('robin@northwind.example', () => address));
    const { rows, gone } = await bookOn(files);

    expect(ownIn(rows[0])).toEqual(address === ROBIN['Addresses'] ? [] : ['Addresses']);
    expect(rows[0]?.keys).toContain('robin@northwind.example');
    expect(rows).toHaveLength(2);
    expect(gone).toEqual([]);
  });

  it('a person whose name and address the owner empties is still known by the old address', async () => {
    const files = await afterOwner((text) => text.replace('| Robin Example | robin@northwind.example |', '| | |'));
    const { rows, gone } = await bookOn(files);

    expect(rows[0]).toMatchObject({ nr: 1, cells: { Name: '', Addresses: '' }, keys: ['robin@northwind.example'] });
    expect(gone).toEqual([]);
  });

  it('a row that the owner took out stays out, by each address that it ever had, until the owner writes it again', async () => {
    const corrected = await afterOwner((text) => text.replace('robin@northwind.example', 'robin@north.example'));
    await run(corrected);
    const without = await saved(corrected, (text) => text.replace(/^\| 1 .*\n/m, ''));
    const book = await bookOn(without);

    expect(namesIn(book)).toEqual(['Jane Doe']);
    expect(book.gone).toEqual(['robin@northwind.example', 'robin@north.example']);

    const back = await bookOn(await saved(without, (text) => `${text}| | Robin | robin@north.example | | | | | | | |\n`));

    expect(back.gone).toEqual(['robin@northwind.example']);
  });

  it('the last row can be taken out too', async () => {
    const files = await afterOwner((text) => text.replace(/^\| 1 .*\n/m, ''), [ROBIN]);

    expect(await run(files)).toEqual({ ok: true, value: { book: { rows: [], gone: ['robin@northwind.example'], top: 1 }, changed: true } });
    expect(Object.keys(files.written)).toEqual([STATE]);
    expect(await run(files)).toMatchObject({ value: { changed: false } });
  });

  it('a row and a cell in which the owner wrote stay, whatever the program does', async () => {
    const files = await afterOwner((text) => text.replace('| Buyer |', '| Cook |'), [ROBIN, JANE, { Name: 'Kim Sample' }]);
    await run(files, (book) => ({ ...book, rows: [] }));

    expect(namesIn(await bookOn(files))).toEqual(['Jane Doe']);

    await run(files, (book) => ({ ...book, rows: book.rows.map((row) => ({ ...row, cells: { Name: 'Other', Title: 'Other' }, wrote: { Name: 'Other', Title: 'Other' } })) }));
    const { rows } = await bookOn(files);

    expect(rows).toMatchObject([{ nr: 2, cells: { Name: 'Other', Title: 'Cook' } }]);
    expect(ownIn(rows[0])).toEqual(['Title']);
  });

  it('a row in which the owner wrote stays at its place', async () => {
    const files = await afterOwner((text) => text.replace('| Buyer |', '| Cook |'), [ROBIN, JANE, { Name: 'Kim Sample' }]);
    await run(files, (book) => ({ ...book, rows: book.rows.filter(({ nr }) => nr !== 2) }));

    expect(namesIn(await bookOn(files))).toEqual(['Robin Example', 'Jane Doe', 'Kim Sample']);
  });

  it('a new row of the owner gets a number, is the owner’s, and the program fills its empty cells', async () => {
    const files = await afterOwner((text) => `${text}|  | Kim Sample | kim@contoso.example | | friend | | | | | |\n`);
    await run(files, (book) => fillAll(book, GUESSES));
    const { rows } = await bookOn(files);
    const kim = rows[2];

    expect(kim).toMatchObject({ nr: 3, cells: { Name: 'Kim Sample', Role: 'friend', Title: 'Manager' } });
    expect(ownIn(kim)).toEqual(['Name', 'Addresses', 'Role']);
    expect(textIn(files, FILE)).toContain('\n| 3 | Kim Sample | kim@contoso.example | Northwind Ltd | friend |');
  });

  it.each([
    ['gone', undefined],
    ['empty', ' \n'],
  ])('a file that is %s comes back whole, with the words of the owner', async (_name, text) => {
    const files = await afterOwner((table) => table.replace('| supplier (guess) |', '| supplier |'));
    await run(files);
    const again = createFilesFake({ texts: { ...(text !== undefined && { [FILE]: text }), [STATE]: textIn(files, STATE) } });
    const { rows } = await bookOn(again);

    expect(rows.map((row) => ownIn(row))).toEqual([['Role'], []]);
    expect(textIn(again, FILE)).toStartWith(PEOPLE_HEAD);
    expect(textIn(again, FILE)).toContain('| 1 | Robin Example | robin@northwind.example | Northwind | supplier |');
  });

  it('each filled cell is the owner’s when the program has no memory of the table', async () => {
    const files = await afterOwner();
    const table = await files.readText(FILE);
    const alone = createFilesFake({ texts: { [FILE]: table.ok ? table.value : '' } });
    const { rows, top } = await bookOn(alone);

    expect(rows.map((row) => ownIn(row))).toEqual([Object.keys(ROBIN), Object.keys(JANE)]);
    expect(top).toBe(2);
  });
});
