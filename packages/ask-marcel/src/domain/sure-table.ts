import type { Result } from './result.ts';
import { err, ok } from './result.ts';

// The one table of a memory file that the program may change. It knows this table for sure, or it changes nothing: no guess.
// All the rest of the file stays as it is, letter by letter, and so does each cell that the program does not write.

export type Cells = Readonly<Record<string, string>>;
// A row as it stands in the file: the parts between its bars. The first and the last one are outside the table.
export type SureRow = { readonly parts: ReadonlyArray<string>; readonly cells: Cells };
export type SureTable = {
  readonly names: ReadonlyArray<string>;
  // The lines above the rows, with the names of the columns, and the lines below the rows.
  readonly above: ReadonlyArray<string>;
  readonly rows: ReadonlyArray<SureRow>;
  readonly below: ReadonlyArray<string>;
};
export type Unsure = { readonly line: number; readonly why: string };

// A bar with a backslash before it is a sign in a cell.
const BAR = /(?<!\\)\|/;
const isBarLine = (line = ''): boolean => line.trimStart().startsWith('|');
const isEmpty = (line = ''): boolean => line.trim() === '';
const partsOf = (line: string): ReadonlyArray<string> => line.split(BAR);
const innerOf = (parts: ReadonlyArray<string>): ReadonlyArray<string> => parts.slice(1, -1);
const textOf = (part: string): string => part.trim().replaceAll(String.raw`\|`, '|');
const namesIn = (line: string): ReadonlyArray<string> => innerOf(partsOf(line)).map((part) => textOf(part));

const isRule = (line = ''): boolean => {
  const cells = isBarLine(line) ? namesIn(line) : [];
  return cells.length > 0 && cells.every((cell) => /^:?-+:?$/.test(cell));
};
const isHeader = (lines: ReadonlyArray<string>, at: number): boolean => isBarLine(lines[at]) && isRule(lines[at + 1]);

// A text as one cell: on one line, with no space around it.
export const cellText = (text: string): string => text.replaceAll(/\s+/g, ' ').trim();
const partFor = (cell: string): string => {
  const safe = cell.replaceAll('|', String.raw`\|`);
  return ` ${safe} `;
};

const unsure = (at: number, why: string): Result<never, Unsure> => err({ line: at + 1, why });

const findHeader = (lines: ReadonlyArray<string>, columns: ReadonlyArray<string>): Result<number, Unsure> => {
  const headers = lines.keys().filter((at) => isHeader(lines, at));
  const ours = headers.filter((at) => new Set(columns).isSubsetOf(new Set(namesIn(lines[at] ?? '')))).toArray();
  const [first, second] = [ours.at(0), ours.at(1)];
  if (first === undefined)
    return unsure(
      Math.max(
        0,
        lines.findIndex((line) => isBarLine(line))
      ),
      `no table has all of these columns: ${columns.join(', ')}`
    );
  return second === undefined ? ok(first) : unsure(second, 'a second table has the same columns');
};

const rowOf = (line: string, names: ReadonlyArray<string>): SureRow | undefined => {
  const parts = partsOf(line);
  if (parts.length !== names.length + 2 || !isEmpty(parts[0]) || !isEmpty(parts.at(-1))) return undefined;
  return { parts, cells: Object.fromEntries(names.map((name, at) => [name, textOf(parts[at + 1] ?? '')])) };
};

// Lines of a table that lost the names of their columns, for example through an empty line in the middle.
const lostRow = (lines: ReadonlyArray<string>, from: number): number =>
  lines.findIndex((line, at) => at >= from && isBarLine(line) && !isBarLine(lines[at - 1]) && !isRule(lines[at + 1]));

export const parseSureTable = (text: string, columns: ReadonlyArray<string>): Result<SureTable, Unsure> => {
  const lines = text.split('\n');
  const header = findHeader(lines, columns);
  if (!header.ok) return header;
  const at = header.value;
  const names = namesIn(lines[at] ?? '');
  if (names.includes('') || new Set(names).size < names.length) return unsure(at, 'two columns have one name, or a column has no name');
  if (namesIn(lines[at + 1] ?? '').length !== names.length) return unsure(at + 1, 'this line does not have one cell for each column');
  const start = at + 2;
  const gap = lines.findIndex((line, one) => one >= start && isEmpty(line));
  const end = gap === -1 ? lines.length : gap;
  const rows = lines.slice(start, end).map((line) => rowOf(line, names));
  const broken = rows.indexOf(undefined);
  if (broken !== -1) return unsure(start + broken, String.raw`this line does not have one cell for each column (a bar in a text needs a \ before it)`);
  const lost = lostRow(lines, end);
  if (lost !== -1) return unsure(lost, 'this line of a table has no column names above it');
  return ok({ names, above: lines.slice(0, start), rows: rows.filter((row) => row !== undefined), below: lines.slice(end) });
};

export const emptyTable = (head: string, columns: ReadonlyArray<string>): SureTable => ({
  names: columns,
  above: [...head.split('\n'), '', `| ${columns.join(' | ')} |`, `|${columns.map(() => ':---|').join('')}`],
  rows: [],
  below: [''],
});

// The row with other texts in some cells. The other cells keep each letter and each space.
export const withCells = ({ names }: SureTable, row: SureRow, cells: Cells): SureRow => ({
  parts: row.parts.map((part, at) => {
    const cell = cells[names[at - 1] ?? ''] ?? textOf(part);
    return cell === textOf(part) ? part : partFor(cell);
  }),
  cells: { ...row.cells, ...cells },
});

// A new row ends as the line of the column names does (on Windows, some editors end each line in another way).
export const freshRow = ({ names, above }: SureTable, cells: Cells): SureRow => ({
  parts: ['', ...names.map((name) => partFor(cells[name] ?? '')), above.at(-2)?.endsWith('\r') ? '\r' : ''],
  cells,
});

export const renderSureTable = ({ above, rows, below }: SureTable): string => [...above, ...rows.map(({ parts }) => parts.join('|')), ...below].join('\n');
