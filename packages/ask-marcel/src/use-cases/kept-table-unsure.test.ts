import { describe, expect, it } from 'bun:test';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { add, afterOwner, bookOn, fillAll, FILE, JANE, ownIn, ROBIN, run, STATE, textIn, WORDS } from '../test-helpers/table-world.ts';

const HEADER = '| Nr | Name | Addresses | Company | Role | Title | Manager | About | Source | Sure |';
const RULE = '|:---|:---|:---|:---|:---|:---|:---|:---|:---|:---|';
const FILL = { Role: 'client', Title: 'Manager' };

const textOn = async (files: FilesFake): Promise<string> => {
  const text = await files.readText(FILE);
  return text.ok ? text.value : '';
};

describe('all that is not the table of the program', () => {
  it('stays letter by letter: the head, a table above, the notes, empty lines, a table below', async () => {
    const above = '# My people\r\n\r\n\r\n| Name | Team |\n|---|---|\n| Kim |  Red  |\n\nSome   words\n\n';
    const below = '\nFirst note.\n\n\nSecond note.  \n| Project | State |\n|---|---|\n| Apollo | on |\n';
    const files = await afterOwner((text) => above + text.slice(text.indexOf(HEADER)) + below);
    await run(files, (book) => fillAll(add(book, { Name: 'Kim' }), FILL));
    const text = textIn(files, FILE);

    expect(text.startsWith(`${above}${HEADER}\n${RULE}\n| 1 |`)).toBe(true);
    expect(text.endsWith(`| 3 | Kim |  |  | client | Manager |  |  |  |  |\n${below}`)).toBe(true);
  });

  it('stays: a column of the owner, a cell with other spaces, the end of each line, a bar with a backslash', async () => {
    const files = await afterOwner((text) =>
      text
        .replace(`${HEADER}\n${RULE}`, () => `${HEADER} My note |\r\n${RULE}---|\r`)
        .replace('| guess |', () => String.raw`| guess |  Paris \| Rome,   by train |${'\r'}`)
        .replace('| yes |', '|yes||')
    );
    await run(files, (book) => fillAll(add(book, { Name: String.raw`A | B \ C` }), FILL));
    const text = textIn(files, FILE);

    expect(text).toContain(String.raw`| client | Manager |  |  |  | guess |  Paris \| Rome,   by train |${'\r\n'}`);
    expect(text).toContain('| client | Manager |  |  |  |yes||\n');
    expect(text).toContain(String.raw`| 3 | A \| B \ C |  |  | client | Manager |  |  |  |  |  |${'\r\n'}`);
    const { rows } = await bookOn(files);
    expect(rows.map((row) => ownIn(row))).toEqual([['My note'], [], []]);
  });

  it('stays: the last row with no line break after it, and a table that starts with spaces', async () => {
    const files = await afterOwner((text) =>
      text
        .trimEnd()
        .replace(HEADER, () => `  ${HEADER}`)
        .replace('| 1 |', '  | 1 |')
    );
    await run(files, (book) => add(book, { Name: 'Kim' }));

    expect(textIn(files, FILE)).toContain(`\n  ${HEADER}\n${RULE}\n  | 1 | Robin`);
    expect(textIn(files, FILE)).toEndWith('| yes |\n| 3 | Kim |  |  |  |  |  |  |  |  |');
  });

  it('takes a text of the program on one line', async () => {
    const files = createFilesFake();
    await run(files, (book) => add(book, { Name: ' Robin\n  Example ' }));

    expect(textIn(files, FILE)).toContain('| 1 | Robin Example |');
    const { rows } = await bookOn(files);
    expect(ownIn(rows[0])).toEqual([]);
  });
});

describe('a table that the program does not know for sure', () => {
  it.each([
    ['a renamed column', (text: string) => text.replace('| Name |', '| Person |'), 7, 'no table has all of these columns: Nr, Name, Addresses'],
    ['no table any more', () => 'Only words', 1, 'no table has all of these columns'],
    ['no bars outside', (text: string) => text.replaceAll(/^\| | \|$/gm, ''), 8, 'no table has all of these columns'],
    ['no rule', (text: string) => text.replace(`${RULE}\n`, ''), 7, 'no table has all of these columns'],
    ['two columns with one name', (text: string) => text.replace(`${HEADER}\n${RULE}`, () => `${HEADER} Note | Note |\n${RULE}---|---|`), 7, 'two columns have one name'],
    ['a column with no name', (text: string) => text.replace(`${HEADER}\n${RULE}`, () => `${HEADER} |\n${RULE}---|`), 7, 'a column has no name'],
    ['words in the place of the rule', (text: string) => text.replace(RULE, () => RULE.replace(':---', 'a ---').replace(':---', ':--- b')), 7, 'no table has all of these columns'],
    ['one word in the rule', (text: string) => text.replace(RULE, () => RULE.replace(':---', '--- b')), 7, 'no table has all of these columns'],
    ['one word at the start of the rule', (text: string) => text.replace(RULE, () => RULE.replace(':---', 'b ---')), 7, 'no table has all of these columns'],
    ['a rule that is too short', (text: string) => text.replace(RULE, '|---|---|'), 8, 'one cell for each column'],
    ['a second table with the same columns', (text: string) => `${text}\n${HEADER}\n${RULE}\n`, 12, 'a second table has the same columns'],
    ['a bar in a cell', (text: string) => text.replace('supplier (guess)', 'supplier | Paris'), 9, 'one cell for each column'],
    ['a cell too few', (text: string) => text.replace('| Buyer |', '|'), 10, 'one cell for each column'],
    ['a row with no first bar', (text: string) => text.replace('| 2 |', 'x 2 | |'), 10, 'one cell for each column'],
    ['words after the last bar', (text: string) => text.replace('| yes |', '|| yes'), 10, 'one cell for each column'],
    ['a note with no empty line above it', (text: string) => `${text}A note.\n`, 11, 'one cell for each column'],
    ['an empty line between two rows', (text: string) => text.replace('| 2 |', '\n| 2 |'), 11, 'has no column names above it'],
    ['a number two times', (text: string) => text.replace('| 2 |', '| 1 |'), 10, '"1" is not a number of this table'],
    ['a number that the program never gave', (text: string) => text.replace('| 2 |', '| 3 |'), 10, '"3" is not a number of this table'],
    ['a number with a letter', (text: string) => text.replace('| 1 |', '| 1b |'), 9, '"1b" is not a number of this table'],
    ['a number with a sign', (text: string) => text.replace('| 1 |', '| -1 |'), 9, '"-1" is not a number of this table'],
    ['a number that is a word', (text: string) => text.replace('| 1 |', '| one |'), 9, '"one" is not a number of this table'],
  ])('%s: nothing is written, and the answer names the line', async (_name, change, line, why) => {
    const files = await afterOwner(change);
    const before = await textOn(files);
    const done = await run(files, (book) => fillAll(book, FILL));

    expect(done).toMatchObject({ ok: false, error: { step: 'people', cause: 'unsure-table' } });
    const message = done.ok ? '' : done.error.message;
    expect(message).toStartWith(`${FILE}, line ${line}: `);
    expect(message).toContain(why);
    expect(files.written).toEqual({});
    expect(await textOn(files)).toBe(before);
  });

  it('a row that the owner put back with its old number is the owner’s', async () => {
    const files = await afterOwner((text) => text.replace(/^\| 1 .*\n/m, ''));
    await run(files);
    const state = textIn(files, STATE);
    const whole = await textOn(await afterOwner());
    const { rows } = await bookOn(createFilesFake({ texts: { [FILE]: whole, [STATE]: state } }));

    expect(rows.map((row) => ownIn(row))).toEqual([Object.keys(ROBIN), []]);
  });

  const row = { nr: 1, cells: { Name: 'Jane' }, wrote: {}, keys: [] };
  const good = { rows: [row], gone: [], top: 1 };
  it.each([
    ['no JSON', 'not json', 'it is not a file of this version'],
    ['another version', { version: 2, book: good }, 'it is not a file of this version'],
    ['no book', { version: 1 }, 'its rows are damaged'],
    ['an empty book', { version: 1, book: null }, 'its rows are damaged'],
    ['no rows', { version: 1, book: { ...good, rows: {} } }, 'its rows are damaged'],
    ['one row that is no row', { version: 1, book: { ...good, rows: [row, 7] } }, 'its rows are damaged'],
    ['a row with no number', { version: 1, book: { ...good, rows: [{ ...row, nr: '1' }] } }, 'its rows are damaged'],
    ['a row with no cells', { version: 1, book: { ...good, rows: [{ ...row, cells: ['Jane'] }] } }, 'its rows are damaged'],
    ['a cell that is no text', { version: 1, book: { ...good, rows: [{ ...row, wrote: { Name: 1 } }] } }, 'its rows are damaged'],
    ['a row with no keys', { version: 1, book: { ...good, rows: [{ ...row, keys: 'jane' }] } }, 'its rows are damaged'],
    ['a last day that is no text', { version: 1, book: { ...good, rows: [{ ...row, last: 7 }] } }, 'its rows are damaged'],
    ['no list of the rows that are gone', { version: 1, book: { ...good, gone: undefined } }, 'its rows are damaged'],
    ['no highest number', { version: 1, book: { ...good, top: undefined } }, 'its rows are damaged'],
    ['a next book that is damaged', { version: 1, book: good, next: 7 }, 'its rows are damaged'],
  ])('the memory of the program has %s: nothing is written', async (_name, state, why) => {
    const files = createFilesFake({ texts: { [STATE]: typeof state === 'string' ? state : JSON.stringify(state) } });
    const message = `cannot read ${STATE}: ${why}. Nothing is changed`;

    expect(await run(files, (book) => add(book, JANE))).toEqual({ ok: false, error: { step: 'people', cause: 'invalid-state', message } });
    expect(files.written).toEqual({});
  });
});

describe('the glossary', () => {
  it('knows a word in small and in capital letters as one, and a corrected word as the same row', async () => {
    const files = createFilesFake();
    await run(files, (book) => add(book, { Word: 'TFR', Meaning: 'a form' }), WORDS);
    const table = Object.entries(files.written).find(([path]) => path.endsWith('glossary.md'));
    const corrected = createFilesFake({ texts: { ...files.written, [table?.[0] ?? '']: (table?.[1] ?? '').replace('TFR', 'tfr-2') } });
    const { rows } = await bookOn(corrected, WORDS);

    expect(table?.[1]?.split('\n')).toEqual([
      '# Glossary',
      '',
      'What the words of the company mean. At most 200 words and 16 KB. Ask Marcel keeps this file.',
      'You can change, add or delete a line: Ask Marcel never writes over your words, and a word that you delete does not come back.',
      'On a new line, leave Nr empty. Keep the names of the columns.',
      '',
      '| Nr | Word | Meaning | Source | Sure | Last used |',
      '|:---|:---|:---|:---|:---|:---|',
      '| 1 | TFR | a form |  |  |  |',
      '',
    ]);
    expect(rows).toMatchObject([{ nr: 1, keys: ['tfr', 'tfr-2'], cells: { Word: 'tfr-2', Meaning: 'a form' } }]);
  });
});
