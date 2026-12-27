import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import type { KeptRow, RowBook, StoredBook } from './row-book.ts';
import { EMPTY_BOOK } from './row-book.ts';
import type { Cells } from './sure-table.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// What the program remembers of a table, as a file: `.marcel/people-state.json` and `.marcel/glossary-state.json`.
const VERSION = 1;

type Fields = Readonly<Record<string, unknown>>;
const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const isTexts = (value: unknown): value is ReadonlyArray<string> => Array.isArray(value) && value.every((one) => typeof one === 'string');
const isCells = (value: unknown): value is Cells => isFields(value) && isTexts(Object.values(value));
const isNumber = (value: unknown): value is number => Number.isSafeInteger(value);

const isSources = (value: unknown): boolean => value === undefined || isTexts(value);
const isDay = (value: unknown): boolean => value === undefined || typeof value === 'string';
const isRow = (value: unknown): value is KeptRow =>
  isFields(value) && isDay(value['last']) && isSources(value['sources']) && isNumber(value['nr']) && isCells(value['cells']) && isCells(value['wrote']) && isTexts(value['keys']);
const isBook = (value: unknown): value is RowBook =>
  isFields(value) && Array.isArray(value['rows']) && value['rows'].every((row) => isRow(row)) && isTexts(value['gone']) && isNumber(value['top']);

// A file with one wrong part is refused as a whole: a row that the program forgets would become the owner's.
export const parseBookFile = (text: string): Result<StoredBook, string> => {
  const { version, book, next } = jsonFieldsOf(text);
  if (version !== VERSION) return err('it is not a file of this version');
  if (!isBook(book)) return err('its rows are damaged');
  if (next === undefined) return ok({ book });
  return isBook(next) ? ok({ book, next }) : err('its rows are damaged');
};

export const NO_BOOK: StoredBook = { book: EMPTY_BOOK };

export const renderBookFile = (stored: StoredBook): string => `${JSON.stringify({ version: VERSION, ...stored }, undefined, 2)}\n`;
