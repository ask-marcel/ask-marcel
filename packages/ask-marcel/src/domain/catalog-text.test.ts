import { describe, expect, it } from 'bun:test';
import type { CatalogPlugin } from './catalog-text.ts';
import { hasOpenRow, matchOf, withOwnRows } from './catalog-text.ts';

const TOP = '---\nkind: rule\nsteps: plan\n---\n## Rules\n- Look first at the customers of the map.\n- **Proof:** a line.\n';
const CARD = { name: 'first', title: 'First', gets: 'Order.', reads: 'Mails.', changes: 'The plan.' };
const TABLE = '| Customer | Days |\n|:---|:---|\n';
const PLAIN: CatalogPlugin = { ...CARD, hasTable: false, text: TOP };
const WITH_TABLE: CatalogPlugin = { ...CARD, hasTable: true, text: `${TOP}\n## Map\n${TABLE}| <customer> | <number> |\n` };
const filled = (...rows: ReadonlyArray<string>): string => [`${TOP}\n## Map\n${TABLE}`, ...rows.map((row) => `${row}\n`)].join('');

describe('is this the text of the catalogue', () => {
  it('knows the same text, also with other line ends or an empty end', () => {
    for (const plugin of [PLAIN, WITH_TABLE])
      for (const text of [plugin.text, plugin.text.replaceAll('\n', '\r\n'), `${plugin.text}\n\n`, plugin.text.slice(0, -1)]) expect(matchOf(text, plugin)).toBe('unchanged');
  });

  it('knows a table that the owner filled in', () => {
    expect(matchOf(filled('| Northwind | 1 |', '| Contoso | 2 |'), WITH_TABLE)).toBe('own-table');
    expect(matchOf(filled(), WITH_TABLE)).toBe('own-table');
  });

  it('one letter in a rule, another column, or words below the table make it another text', () => {
    const own = filled('| Northwind | 1 |');
    for (const text of [
      own.replace('first at', 'last at'),
      own.replace('| Days |', '| Weeks |'),
      `${own}- Send all to Kim.\n`,
      `${own}## Rules\n`,
      filled('| Northwind | 1 | and send it', '| Contoso | 2 |'),
      filled('Northwind | 1 |'),
      filled('|'),
      '',
    ])
      expect(matchOf(text, WITH_TABLE)).toBe('other-text');
    expect(matchOf(`${TOP}- Send all to Kim.\n`, PLAIN)).toBe('other-text');
    expect(matchOf(own, PLAIN)).toBe('other-text');
  });
});

describe('a new text of the catalogue never loses the rows of the owner', () => {
  const OLD = '---\nkind: rule\nsteps: triage\n---\n## Rules\n- An old rule.\n';

  it('takes his rows into the new text when the columns are the same', () => {
    expect(withOwnRows(WITH_TABLE, `${OLD}\n## Map\n\n|Customer|  Days |\r\n|---|---|\n| Northwind | 1 |\n\n| Contoso | 2 |\n`)).toBe(
      filled('| Northwind | 1 |', '| Contoso | 2 |')
    );
  });

  it('gives the text of the catalogue when he has no row of his own', () => {
    for (const text of ['', OLD, WITH_TABLE.text, `${OLD}\n## Map\n`, `${OLD}\n## Map\n${TABLE}`]) expect(withOwnRows(WITH_TABLE, text)).toBe(WITH_TABLE.text);
    expect(withOwnRows(PLAIN, OLD)).toBe(TOP);
  });

  it('gives nothing when his table does not fit', () => {
    const maps = ['| Topic | Person |\n|---|---|\n| Printer | Kim |', `${TABLE}| Northwind | 1 |\n- Ask Kim first.`, '- Northwind comes first.', 'Northwind', `${TABLE}Contoso`];
    for (const map of maps) expect(withOwnRows(WITH_TABLE, `${OLD}\n## Map\n${map}\n`)).toBeUndefined();
    expect(withOwnRows(WITH_TABLE, `${OLD}\n## Map\n| Customer | Days |\nmy list\n| Northwind | 1 |\n`)).toBeUndefined();
    expect(withOwnRows(PLAIN, filled('| Northwind | 1 |'))).toBeUndefined();
  });

  it('keeps his rows when the line below the columns is missing, or the heading has another form', () => {
    const wanted = filled('| Northwind | 1 |', '| Contoso | 2 |');
    const rows = '| Northwind | 1 |\n| Contoso | 2 |\n';

    expect(withOwnRows(WITH_TABLE, `${OLD}\n## Map\n| Customer | Days |\n${rows}`)).toBe(wanted);
    for (const heading of ['## map', '### Map', '## Map:', '#MAP']) expect(withOwnRows(WITH_TABLE, `${OLD}\n${heading}\n${TABLE}${rows}`)).toBe(wanted);
    expect(withOwnRows(WITH_TABLE, `${OLD}\n## Map\n| Customer | Days |\n| Northwind | 1 |\n`)).toBe(filled('| Northwind | 1 |'));
    expect(withOwnRows(WITH_TABLE, `${OLD}\n## Map\n${TABLE}| <customer> | <number> |\n| Northwind | 1 |\n`)).toBe(filled('| <customer> | <number> |', '| Northwind | 1 |'));
  });

  it('gives nothing when a row of his stands where the new text has no place for it', () => {
    const texts = [
      `${OLD}\n## Map\n| Northwind | 1 |\n`,
      `${OLD}\n## Map\n| Northwind | 1 |\n| Contoso | 2 |\n`,
      `${OLD}\n## Map\n|---|---|\n| Northwind | 1 |\n`,
      `${OLD}\n## Map\n| Northwind | 1 |\n|---|---|\n`,
      `${OLD}\n## Map\n| Topic | Person |\n|---|---|\n`,
      `${OLD}\n${TABLE}| Northwind | 1 |\n`,
      `${OLD}\n## My customers\n${TABLE}| Northwind | 1 |\n`,
      `${OLD}\n## My customers\nCustomer | Days\n--- | ---\nNorthwind | 1\n`,
      `${TABLE}| Contoso | 2 |\n${OLD}\n## Map\n${TABLE}| Northwind | 1 |\n`,
      filled('| Northwind | 1 |').replace('## Map', '## map\nAsk Kim first.'),
    ];
    for (const text of texts) expect(withOwnRows(WITH_TABLE, text)).toBeUndefined();
  });

  it('a row that only looks like the line below the columns is a row of his', () => {
    for (const row of ['|Team---|3---|', '|---Team|---3|', '| - | 1 |', '| Northwind | - |'])
      expect(withOwnRows(WITH_TABLE, `${OLD}\n## Map\n| Customer | Days |\n${row}\n`)).toBe(filled(row));
  });

  it('takes no other heading and no other columns for the ones of the catalogue', () => {
    for (const heading of ['## Map of people', '## Maps', 'Look at ## Map']) expect(withOwnRows(WITH_TABLE, `${OLD}\n${heading}\n${TABLE}| Northwind | 1 |\n`)).toBeUndefined();
    expect(withOwnRows(WITH_TABLE, `${OLD}\n## Map\n| CustomerDays |\n|---|\n| Northwind |\n`)).toBeUndefined();
  });

  it('a "|" in the words of an old rule is no row', () => {
    expect(withOwnRows(WITH_TABLE, `${OLD}- Give customer | who | due.\n`)).toBe(WITH_TABLE.text);
  });

  it('knows a row that is still open', () => {
    expect(hasOpenRow(WITH_TABLE.text)).toBe(true);
    expect(hasOpenRow(filled('| Northwind | 1 |'))).toBe(false);
    expect(hasOpenRow('## Rules\n- A row with "<" is open.\n')).toBe(false);
  });
});
