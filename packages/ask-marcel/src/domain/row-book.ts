import type { Cells } from './sure-table.ts';
import { cellText } from './sure-table.ts';

// What the program remembers of a table that the owner writes too. Whose word it is, is one fact of each cell: the text
// that the program wrote there last. The same text is the program's. Another text is the owner's, also an empty one.

export type KeptRow = {
  // The number in the first column. It never changes, so a row stays the same person or word after each correction.
  readonly nr: number;
  // The cells as they stand in the file, and the text that the program wrote last in each one.
  readonly cells: Cells;
  readonly wrote: Cells;
  // Each key that the row ever had: an address that the owner corrected still leads to this person. A key that the owner
  // took out beside another one is not in it any more.
  readonly keys: ReadonlyArray<string>;
  // The last day on which the program saw the person or the word. Not in the table.
  readonly last?: string;
  // The addresses that the facts of the program are about. Not in the table.
  readonly sources?: ReadonlyArray<string>;
};

export type RowBook = {
  readonly rows: ReadonlyArray<KeptRow>;
  // The keys of the rows that the owner took out: they do not come back.
  readonly gone: ReadonlyArray<string>;
  // The highest number that a row ever had.
  readonly top: number;
};

// `next` is there only while a write is on its way: a stop can leave the file with the one or the other.
export type StoredBook = { readonly book: RowBook; readonly next?: RowBook };

export const EMPTY_BOOK: RowBook = { rows: [], gone: [], top: 0 };

// The keys of a row: two rows with one key are one person, or one word.
export type KeysOf = (cells: Cells) => ReadonlyArray<string>;
export type FileRow = { readonly nr: number | undefined; readonly cells: Cells };

export const isOwn = (row: KeptRow, column: string): boolean => (row.cells[column] ?? '') !== (row.wrote[column] ?? '');
export const hasOwn = (row: KeptRow): boolean => Object.keys(row.cells).some((column) => isOwn(row, column));

const union = (one: ReadonlyArray<string>, other: ReadonlyArray<string>): ReadonlyArray<string> => [...new Set([...one, ...other])];
const asCells = (cells: Cells): Cells => Object.fromEntries(Object.entries(cells).map(([column, text]) => [column, cellText(text)]));

// The new texts of the program in a row: only where the owner wrote nothing.
export const fillRow = <Row extends KeptRow>(row: Row, cells: Cells): Row => {
  const free = Object.fromEntries(Object.entries(asCells(cells)).filter(([column]) => !isOwn(row, column)));
  return { ...row, cells: { ...row.cells, ...free }, wrote: { ...row.wrote, ...free } };
};

// What the owner said in the run: from now on it is the owner's, as if the owner wrote it in the file.
export const ownRow = (row: KeptRow, cells: Cells): KeptRow => ({
  ...row,
  cells: { ...row.cells, ...asCells(cells) },
  wrote: { ...row.wrote, ...Object.fromEntries(Object.keys(cells).map((column) => [column, ''])) },
});

// A row of the program. Its number comes with the write.
export const newRow = (cells: Cells): KeptRow => ({ nr: 0, cells: asCells(cells), wrote: asCells(cells), keys: [] });

export const numbered = (book: RowBook, keysOf: KeysOf): RowBook => {
  const fresh = book.rows.filter(({ nr }) => nr === 0);
  const rows = book.rows.map((row) => ({ ...row, nr: row.nr === 0 ? book.top + 1 + fresh.indexOf(row) : row.nr, keys: union(row.keys, keysOf(row.cells)) }));
  return { ...book, rows, top: book.top + fresh.length };
};

const rowWith = (book: RowBook | undefined, nr: number | undefined): KeptRow | undefined => book?.rows.find((row) => row.nr === nr);

// What one row of the file says after a stop: over 0 for the next book, under 0 for the one of before. An empty cell says
// nothing: the owner can empty a cell too.
const signOf = ({ book, next }: StoredBook, { nr, cells }: FileRow): number => {
  const [before, after] = [rowWith(book, nr), rowWith(next, nr)];
  if (before === undefined || after === undefined) return Number(after !== undefined) - Number(before !== undefined);
  const changed = Object.entries(cells).filter(([column, text]) => text !== '' && before.wrote[column] !== after.wrote[column]);
  return changed.reduce((sum, [column, text]) => sum + Number(text === after.wrote[column]) - Number(text === before.wrote[column]), 0);
};

// A text that the program was about to write is the program's, also when most of the file is from before.
const withNext = (row: KeptRow, next: KeptRow | undefined): KeptRow => {
  const came = Object.entries(row.cells).filter(([column, text]) => text !== '' && text === next?.wrote[column]);
  return { ...row, wrote: { ...row.wrote, ...Object.fromEntries(came) } };
};

// The keys of a row after the owner. A corrected address still leads to this person. But when the owner takes one address
// out, and leaves another that was there, these are two persons again: the address is free.
const keysAfter = (known: KeptRow | undefined, cells: Cells, keysOf: KeysOf): ReadonlyArray<string> => {
  if (known === undefined) return keysOf(cells);
  const [before, now] = [keysOf(known.cells), keysOf(cells)];
  const isSplit = now.length > 0 && now.every((key) => before.includes(key));
  const free = isSplit ? before.filter((key) => !now.includes(key)) : [];
  return union(known.keys, now).filter((key) => !free.includes(key));
};

const followRow = (row: FileRow, known: KeptRow | undefined, keysOf: KeysOf): KeptRow => ({
  ...(known ?? { nr: row.nr ?? 0, wrote: {} }),
  cells: row.cells,
  keys: keysAfter(known, row.cells, keysOf),
});

// The book after what the owner changed in the file. A row that is not there any more was taken out by the owner, with one
// exception: after a stop, a row that the program itself was about to take out.
export const followOwner = (stored: StoredBook, rows: ReadonlyArray<FileRow>, keysOf: KeysOf): RowBook => {
  const { book, next } = stored;
  const isAfter = rows.reduce((sum, row) => sum + signOf(stored, row), 0) > 0;
  const known = isAfter && next !== undefined ? next : book;
  const there = new Set(rows.map(({ nr }) => nr));
  const byProgram = ({ nr }: KeptRow): boolean => next !== undefined && !isAfter && rowWith(next, nr) === undefined;
  const taken = known.rows.filter((row) => !there.has(row.nr) && !byProgram(row));
  const top = Math.max(book.top, next?.top ?? 0, ...rows.map(({ nr = 0 }) => nr));
  const follow = (row: FileRow): KeptRow => {
    const coming = isAfter ? undefined : rowWith(next, row.nr);
    return withNext(followRow(row, rowWith(known, row.nr) ?? coming, keysOf), coming);
  };
  const followed = numbered({ rows: rows.map((row) => follow(row)), gone: [], top }, keysOf);
  const keys = new Set(followed.rows.flatMap((row) => row.keys));
  return {
    ...followed,
    gone: union(
      known.gone,
      taken.flatMap((row) => row.keys)
    ).filter((key) => !keys.has(key)),
  };
};

const ownKept = (row: KeptRow, before: KeptRow | undefined): KeptRow => {
  if (before === undefined) return row;
  const own = Object.keys(before.cells).filter((column) => isOwn(before, column));
  const from = (cells: Cells): Cells => Object.fromEntries(own.map((column) => [column, cells[column] ?? '']));
  return { ...row, cells: { ...row.cells, ...from(before.cells) }, wrote: { ...row.wrote, ...from(before.wrote) } };
};

// The next book of the program with all that the owner wrote, whatever the program did: a row in which the owner wrote stays,
// at its place, and so does each cell of the owner.
export const withOwner = (before: RowBook, next: RowBook): RowBook => {
  const rows = next.rows.map((row) => ownKept(row, rowWith(before, row.nr)));
  const lost = before.rows.filter((row) => hasOwn(row) && rowWith(next, row.nr) === undefined);
  return { ...next, rows: lost.reduce((all, row) => all.toSpliced(before.rows.indexOf(row), 0, row), rows) };
};
