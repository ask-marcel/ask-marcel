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

const columnsOf = (line: string): string =>
  line
    .split('|')
    .map((cell) => cell.trim())
    .join('|');

// All that stands below `## Map` in a text, with no empty line.
const mapOf = (text: string): ReadonlyArray<string> => {
  const lines = linesOf(text).map((line) => line.trim());
  const at = lines.indexOf(HEADING);
  return at === -1 ? [] : lines.slice(at + 1).filter((line) => line !== '');
};

// The text of the catalogue, with the rows that the owner wrote in the text that he has now. Undefined: he has rows that do
// not fit the table of the catalogue, so a new text would lose them.
export const withOwnRows = (plugin: CatalogPlugin, text: string): string | undefined => {
  const { top, rows } = splitAtRows(plugin.text);
  const [columns = '', line = '', ...own] = mapOf(text);
  const [wanted = ''] = mapOf(plugin.text);
  if (own.every((row) => rows.includes(row)) && [columns, line].every((one) => one === '' || isRow(one))) return plugin.text;
  const fits = columnsOf(columns) === columnsOf(wanted) && [line, ...own].every((row) => isRow(row));
  return fits ? `${[top, ...own].join('\n')}\n` : undefined;
};

// Is a row of the table still open? "<" stands only there in an open place.
export const hasOpenRow = (text: string): boolean => mapOf(text).some((row) => row.includes('<'));
