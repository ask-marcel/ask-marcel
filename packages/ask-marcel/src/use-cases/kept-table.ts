import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { FileRow, KeptRow, KeysOf, RowBook, StoredBook } from '../domain/row-book.ts';
import { followOwner, numbered, withOwner } from '../domain/row-book.ts';
import { NO_BOOK, parseBookFile, renderBookFile } from '../domain/row-book-file.ts';
import type { SureTable, Unsure } from '../domain/sure-table.ts';
import { emptyTable, freshRow, parseSureTable, renderSureTable, withCells } from '../domain/sure-table.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';
import { writeFiles } from './write-files.ts';

// A memory table that the program and the owner both write (`people.md`, `glossary.md`). The owner can change each line,
// and the program never writes over it. When the program does not know the table for sure, it writes nothing and names the line.

export type TableSpec = {
  readonly step: string;
  // The table and what the program remembers of it, from `.marcel`.
  readonly file: string;
  readonly state: string;
  readonly head: string;
  // The columns of the program. The first one holds the number of the row.
  readonly columns: ReadonlyArray<string>;
  readonly keysOf: KeysOf;
};

export type TablePlace = { readonly files: Files; readonly home: string; readonly spec: TableSpec };
export type TableChange = { readonly book: RowBook; readonly changed: boolean };

// `book` has the owner's changes, with one row for each row of `table`, in its order. `text` and `state` are on the disk now.
type KeptTable = { readonly book: RowBook; readonly table: SureTable; readonly text: string; readonly state: string };

const TRIES = 3;

const textAt = async ({ files, home, spec }: TablePlace, file: string): Promise<Result<string, StepError>> => {
  const text = await files.readText(`${home}/${file}`);
  if (text.ok) return text;
  return text.error.kind === 'not-found' ? ok('') : err({ step: spec.step, cause: text.error.kind, message: text.error.message });
};

const bookIn = (state: string, { home, spec }: TablePlace): Result<StoredBook, StepError> => {
  if (state === '') return ok(NO_BOOK);
  const stored = parseBookFile(state);
  if (stored.ok) return stored;
  return err({ step: spec.step, cause: 'invalid-state', message: `cannot read ${home}/${spec.state}: ${stored.error}. Nothing is changed` });
};

const unsureTable = ({ home, spec }: TablePlace, { line, why }: Unsure): Result<never, StepError> =>
  err({ step: spec.step, cause: 'unsure-table', message: `${home}/${spec.file}, line ${line}: ${why}. Nothing is changed. Correct this line, then the next run goes on` });

// The number of a row: none on a new line of the owner. A number that is not known for sure is no number of this table.
const NR = /^[1-9]\d{0,8}$/;
const isWrongNr = (nr: string, at: number, all: ReadonlyArray<string>, top: number): boolean => nr !== '' && (!NR.test(nr) || Number(nr) > top || all.indexOf(nr) !== at);

const fileRows = ({ rows }: SureTable, column: string): ReadonlyArray<FileRow> =>
  rows.map(({ cells: { [column]: nr = '', ...cells } }) => ({ nr: nr === '' ? undefined : Number(nr), cells }));

// The first write, and a file that is gone or empty: all rows come back, with the words of the owner in them.
const freshTable = ({ spec }: TablePlace, { book, next = book }: StoredBook, state: string, text: string): KeptTable => ({
  book: next,
  table: emptyTable(spec.head, spec.columns),
  text,
  state,
});

const knownTable = (place: TablePlace, stored: StoredBook, state: string, text: string): Result<KeptTable, StepError> => {
  const { columns, keysOf } = place.spec;
  const [nrColumn = ''] = columns;
  const table = parseSureTable(text, columns);
  if (!table.ok) return unsureTable(place, table.error);
  // With no state file, each row is the owner's, whatever its number.
  const top = state === '' ? Infinity : Math.max(stored.book.top, stored.next?.top ?? 0);
  const nrs = table.value.rows.map((row) => row.cells[nrColumn] ?? '');
  const wrong = nrs.findIndex((nr, at) => isWrongNr(nr, at, nrs, top));
  if (wrong !== -1)
    return unsureTable(place, {
      line: table.value.above.length + wrong + 1,
      why: `"${nrs[wrong]}" is not a number of this table, or it is there two times. Leave ${nrColumn} empty on a new line`,
    });
  return ok({ book: followOwner(stored, fileRows(table.value, nrColumn), keysOf), table: table.value, text, state });
};

const readKept = async (place: TablePlace): Promise<Result<KeptTable, StepError>> => {
  const { spec } = place;
  const text = await textAt(place, spec.file);
  if (!text.ok) return text;
  const state = await textAt(place, spec.state);
  if (!state.ok) return state;
  const stored = bookIn(state.value, place);
  if (!stored.ok) return stored;
  return text.value.trim() === '' ? ok(freshTable(place, stored.value, state.value, text.value)) : knownTable(place, stored.value, state.value, text.value);
};

// Each row has each column, as the next read gives it back.
const wholeRow = ({ names }: SureTable, nrColumn: string, row: KeptRow): KeptRow => ({
  ...row,
  cells: Object.fromEntries(names.filter((name) => name !== nrColumn).map((name) => [name, row.cells[name] ?? ''])),
});

const tableAfter = ({ book, table }: KeptTable, nrColumn: string, next: RowBook): SureTable => {
  const inFile = new Map(table.rows.map((row, at) => [book.rows[at]?.nr, row]));
  const rows = next.rows.map(({ nr, cells }) => {
    const [row, all] = [inFile.get(nr), { ...cells, [nrColumn]: String(nr) }];
    return row === undefined ? freshRow(table, all) : withCells(table, row, all);
  });
  return { ...table, rows };
};

type Write = { readonly kept: KeptTable; readonly text: string; readonly next: RowBook };

const isDone = ({ kept, text, next }: Write): boolean => {
  const isNothing = kept.state === '' && next.rows.length === 0 && next.gone.length === 0;
  return text === kept.text && (isNothing || kept.state === renderBookFile({ book: next }));
};

// Notes the next book beside the one of before, then takes one more look at the table. False: the owner saved it since the read.
const isReady = async (place: TablePlace, { kept, next }: Write): Promise<Result<boolean, StepError>> => {
  const { files, home, spec } = place;
  const noted = await writeFiles(files, spec.step, [[`${home}/${spec.state}`, renderBookFile({ book: kept.book, next })]]);
  if (!noted.ok) return noted;
  const now = await textAt(place, spec.file);
  return now.ok ? ok(now.value === kept.text) : now;
};

// The state first, then the table, then the state alone: after a stop at any place, the next read still knows which words
// are the program's. Undefined: the owner saved the table in between, and nothing is changed in it.
const writeBoth = async (place: TablePlace, write: Write): Promise<Result<boolean | undefined, StepError>> => {
  if (isDone(write)) return ok(false);
  const { files, home, spec } = place;
  const state = [`${home}/${spec.state}`, renderBookFile({ book: write.next })] as const;
  if (write.text === write.kept.text) {
    const followed = await writeFiles(files, spec.step, [state]);
    return followed.ok ? ok(true) : followed;
  }
  const ready = await isReady(place, write);
  if (!ready.ok) return ready;
  if (!ready.value) return ok(undefined);
  const written = await writeFiles(files, spec.step, [[`${home}/${spec.file}`, write.text], state]);
  return written.ok ? ok(true) : written;
};

// Reads the table, follows the owner, and writes what `change` gives. When the owner saves the table in between, it begins
// again, a few times.
export const updateTable = async (place: TablePlace, change: (book: RowBook) => RowBook): Promise<Result<TableChange, StepError>> => {
  const { spec, home } = place;
  const [nrColumn = ''] = spec.columns;
  for (let tries = 0; tries < TRIES; tries += 1) {
    const kept = await readKept(place);
    if (!kept.ok) return kept;
    const after = numbered(withOwner(kept.value.book, change(kept.value.book)), spec.keysOf);
    const next = { ...after, rows: after.rows.map((row) => wholeRow(kept.value.table, nrColumn, row)) };
    const text = next.rows.length === 0 && kept.value.text === '' ? '' : renderSureTable(tableAfter(kept.value, nrColumn, next));
    const written = await writeBoth(place, { kept: kept.value, text, next });
    if (!written.ok) return written;
    if (written.value !== undefined) return ok({ book: next, changed: written.value });
  }
  return err({
    step: spec.step,
    cause: 'busy',
    message: `${home}/${spec.file} changed ${TRIES} times while the program worked. Nothing is changed in it: the next run tries again`,
  });
};
