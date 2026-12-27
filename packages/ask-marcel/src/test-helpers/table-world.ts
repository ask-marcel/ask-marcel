import { GLOSSARY_COLUMNS, GLOSSARY_HEAD, glossaryKeysOf } from '../domain/glossary-table.ts';
import { PEOPLE_COLUMNS, PEOPLE_HEAD, peopleKeysOf } from '../domain/people-table.ts';
import type { Result } from '../domain/result.ts';
import type { KeptRow, RowBook } from '../domain/row-book.ts';
import { fillRow, isOwn, newRow } from '../domain/row-book.ts';
import type { Cells } from '../domain/sure-table.ts';
import type { TableChange, TablePlace, TableSpec } from '../use-cases/kept-table.ts';
import { updateTable } from '../use-cases/kept-table.ts';
import type { StepError } from '../use-cases/ports/step-error.ts';
import type { FilesFake, FilesFakeSeed } from './files-fake.ts';
import { createFilesFake } from './files-fake.ts';

// A workspace with a memory table that the program and the owner both write, on fake files.
export const HOME = '/work/.marcel';
export const FILE = `${HOME}/memory/people.md`;
export const STATE = `${HOME}/people-state.json`;
export const PEOPLE: TableSpec = { step: 'people', file: 'memory/people.md', state: 'people-state.json', head: PEOPLE_HEAD, columns: PEOPLE_COLUMNS, keysOf: peopleKeysOf };
export const WORDS: TableSpec = { step: 'words', file: 'memory/glossary.md', state: 'glossary-state.json', head: GLOSSARY_HEAD, columns: GLOSSARY_COLUMNS, keysOf: glossaryKeysOf };

export const ROBIN: Cells = { Name: 'Robin Example', Addresses: 'robin@northwind.example', Company: 'Northwind', Role: 'supplier (guess)', Sure: 'guess' };
export const JANE: Cells = { Name: 'Jane Doe', Addresses: 'jane.doe@contoso.example', Title: 'Buyer', Sure: 'yes' };

export type Change = (book: RowBook) => RowBook;
export const placeOf = (files: FilesFake, spec: TableSpec = PEOPLE): TablePlace => ({ files, home: HOME, spec });
export const run = async (files: FilesFake, change: Change = (book) => book, spec: TableSpec = PEOPLE): Promise<Result<TableChange, StepError>> =>
  updateTable(placeOf(files, spec), change);

export const add = (book: RowBook, ...rows: ReadonlyArray<Cells>): RowBook => ({ ...book, rows: [...book.rows, ...rows.map((cells) => newRow(cells))] });
export const fillAll = (book: RowBook, cells: Cells): RowBook => ({ ...book, rows: book.rows.map((row) => fillRow(row, cells)) });

export const bookOn = async (files: FilesFake, spec: TableSpec = PEOPLE): Promise<RowBook> => {
  const done = await run(files, undefined, spec);
  if (!done.ok) throw new Error(done.error.message);
  return done.value.book;
};
export const ownIn = (row: KeptRow | undefined): ReadonlyArray<string> => (row === undefined ? [] : Object.keys(row.cells).filter((column) => isOwn(row, column)));
export const namesIn = (book: RowBook): ReadonlyArray<string> => book.rows.map(({ cells }) => cells['Name'] ?? '');
export const textIn = (files: FilesFake, path: string): string => files.written[path] ?? '';

const same = (text: string): string => text;
// The workspace as it is on the disk, after a change that the owner made in the table.
export const saved = async (files: FilesFake, change = same, seed: FilesFakeSeed = {}): Promise<FilesFake> => {
  const [table, state] = [await files.readText(FILE), await files.readText(STATE)];
  return createFilesFake({ ...seed, texts: { ...(table.ok && { [FILE]: change(table.value) }), ...(state.ok && { [STATE]: state.value }) } });
};

// The same, after a first write of the program with these rows.
export const afterOwner = async (change = same, rows: ReadonlyArray<Cells> = [ROBIN, JANE], seed: FilesFakeSeed = {}): Promise<FilesFake> => {
  const first = createFilesFake();
  await run(first, (book) => add(book, ...rows));
  return saved(first, change, seed);
};
