// The catalogue has plugin texts that everybody can add. The owner fills in the table of some of them, and the text on his
// disk can be older or his own. So the program compares, and never believes a file that says where it comes from.

export type CatalogPlugin = {
  readonly name: string;
  readonly title: string;
  readonly gets: string;
  readonly reads: string;
  readonly changes: string;
  // `## Map` has open places that the owner fills in.
  readonly hasTable: boolean;
  readonly text: string;
};

// `own-table`: only the rows of the table differ.
export type CatalogMatch = 'unchanged' | 'own-table' | 'other-text';

const HEADING = '## Map';
// The heading, the names of the columns and the line below them.
const TABLE_TOP = 3;
const isRow = (line: string): boolean => line.startsWith('|') && line.endsWith('|') && line.length > 1;
const linesOf = (text: string): ReadonlyArray<string> => text.replaceAll('\r\n', '\n').split('\n');
const withoutEnd = (lines: ReadonlyArray<string>): ReadonlyArray<string> => lines.slice(0, lines.findLastIndex((line) => line !== '') + 1);

type Split = { readonly top: string; readonly rows: ReadonlyArray<string> };
const splitAtRows = (text: string): Split => {
  const lines = withoutEnd(linesOf(text));
  const at = lines.indexOf(HEADING);
  return at === -1 ? { top: lines.join('\n'), rows: [] } : { top: lines.slice(0, at + TABLE_TOP).join('\n'), rows: lines.slice(at + TABLE_TOP) };
};

export const matchOf = (text: string, plugin: CatalogPlugin): CatalogMatch => {
  const [own, wanted] = [splitAtRows(text), splitAtRows(plugin.text)];
  if (own.top !== wanted.top || own.rows.some((row) => !isRow(row))) return 'other-text';
  return own.rows.join('\n') === wanted.rows.join('\n') ? 'unchanged' : 'own-table';
};

// A line of a table, whatever spaces its cells have.
const cellsOf = (line: string): string =>
  line
    .split('|')
    .map((cell) => cell.trim())
    .join('|');

// The line below the names of the columns.
const isSeparator = (line: string): boolean => /^\|(?:\s*:?-+:?\s*\|)+$/.test(line);

const trimmedLinesOf = (text: string): ReadonlyArray<string> =>
  linesOf(text)
    .map((line) => line.trim())
    .filter((line) => line !== '');

// All that stands below the heading of the table, also when the owner writes the heading in his own way: "### map:".
const mapOf = (text: string): ReadonlyArray<string> => {
  const lines = trimmedLinesOf(text);
  const at = lines.findIndex((line) => /^#+\s*map\s*:?$/i.test(line));
  return at === -1 ? [] : lines.slice(at + 1);
};

// Each line of a table in the whole text, under any heading or none. A rule can have a "|" in its words, so a list line is none.
const tableLinesOf = (text: string): ReadonlyArray<string> => trimmedLinesOf(text).filter((line) => line.includes('|') && !line.startsWith('- '));

// The rows that he wrote below `## Map`. Undefined: something there does not fit the table of the catalogue.
const rowsThatFit = (map: ReadonlyArray<string>, wanted: string): ReadonlyArray<string> | undefined => {
  const [columns = '', line = '', ...others] = map;
  const rows = line === '' || isSeparator(line) ? others : [line, ...others];
  return cellsOf(columns) === cellsOf(wanted) && rows.every((row) => isRow(row)) ? rows : undefined;
};

// The text of the catalogue, with the rows that the owner wrote in the text that he has now. Undefined: he has something in a
// table that the new text would lose. The last look is at his whole text, so the form of his table does not matter.
export const withOwnRows = (plugin: CatalogPlugin, text: string): string | undefined => {
  const { top, rows } = splitAtRows(plugin.text);
  const [wanted = ''] = mapOf(plugin.text);
  const known = new Set([wanted, ...rows].map((line) => cellsOf(line)));
  const isOwn = (line: string): boolean => !isSeparator(line) && !known.has(cellsOf(line));
  const map = mapOf(text);
  const own = map.some((line) => isOwn(line)) ? rowsThatFit(map, wanted) : [];
  if (own === undefined) return undefined;
  const next = own.length === 0 ? plugin.text : `${[top, ...own].join('\n')}\n`;
  const kept = new Set(tableLinesOf(next).map((line) => cellsOf(line)));
  return tableLinesOf(text).every((line) => !isOwn(line) || kept.has(cellsOf(line))) ? next : undefined;
};

// Is a row of the table still open? "<" stands only there in an open place.
export const hasOpenRow = (text: string): boolean => mapOf(text).some((row) => row.includes('<'));
