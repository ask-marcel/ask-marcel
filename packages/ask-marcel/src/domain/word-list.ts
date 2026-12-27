import { glossaryKeysOf } from './glossary-table.ts';
import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import type { KeptRow, RowBook } from './row-book.ts';
import { fillRow, hasOwn, isOwn, newRow, ownRow } from './row-book.ts';
import { wordKey } from './special-words.ts';
import type { WordOp } from './word-ops.ts';

// The glossary after a run: when each word was used last, which words leave, and what the operations change.

export const MAX_WORD_ROWS = 200;
const LAST_USED = 'Last used';

export type RefusedWord = { readonly at: number; readonly why: string };
export type WordsApplied = { readonly book: RowBook; readonly refused: ReadonlyArray<RefusedWord> };
// `problems`: why the note of an operation does not explain the word.
export type WordFacts = { readonly today: string; readonly problems: ReadonlyMap<WordOp, string> };

type Step = Result<RowBook, string>;

const rowOf = ({ rows }: RowBook, word: string): KeptRow | undefined => rows.find(({ cells }) => glossaryKeysOf(cells).includes(wordKey(word)));
const lastOf = ({ cells }: KeptRow): string => cells[LAST_USED] ?? '';
const byDay = (one: string, other: string): number => one.localeCompare(other);

// `used`: the last day on which a note has the word, by its key. A word that nobody used since `since` leaves, never one in
// which the owner wrote. A row with no day gets the day of today.
export const wordsAfter = (book: RowBook, used: ReadonlyMap<string, string>, days: { readonly today: string; readonly since: string }): RowBook => {
  const rows = book.rows.map((row) => {
    const seen = glossaryKeysOf(row.cells).flatMap((key) => used.get(key) ?? []);
    const last = [...seen, lastOf(row)].toSorted(byDay).at(-1) ?? '';
    return fillRow(row, { ...(hasOwn(row) && { Sure: 'you' }), [LAST_USED]: last || days.today });
  });
  return { ...book, rows: rows.filter((row) => hasOwn(row) || lastOf(row) >= days.since) };
};

// One more row. When the list is full, the word that nobody used for the longest time leaves.
const withRow = (book: RowBook, row: KeptRow): Step => {
  if (book.rows.length < MAX_WORD_ROWS) return ok({ ...book, rows: [...book.rows, row] });
  const [oldest] = book.rows.filter((one) => !hasOwn(one)).toSorted((one, other) => byDay(lastOf(one), lastOf(other)));
  if (oldest === undefined) return err(`the list has ${MAX_WORD_ROWS} words of the owner: only the owner takes one out`);
  return ok({ ...book, rows: [...book.rows.filter((one) => one !== oldest), row] });
};

const put = (book: RowBook, word: string, change: (row: KeptRow) => KeptRow): Step => {
  const row = rowOf(book, word);
  if (row === undefined) return withRow(book, change(newRow({ Word: word })));
  return ok({ ...book, rows: book.rows.map((one) => (one === row ? change(row) : one)) });
};

const ignore = (book: RowBook, word: string): Step => {
  const row = rowOf(book, word);
  if (row !== undefined && hasOwn(row)) return err('the owner wrote in this line: only the owner takes it out');
  return ok({ ...book, rows: book.rows.filter((one) => one !== row), gone: [...new Set([...book.gone, wordKey(word)])] });
};

const explain = (book: RowBook, op: Extract<WordOp, { readonly meaning: string }>, today: string): Step => {
  const { word, meaning } = op;
  const row = rowOf(book, word);
  if (row !== undefined && isOwn(row, 'Meaning') && row.cells['Meaning'] !== meaning) return err('the owner wrote the meaning: only the owner changes it, in the file');
  const wanted = { ...book, gone: book.gone.filter((key) => key !== wordKey(word)) };
  if (op.op === 'confirm') return put(wanted, word, (one) => fillRow(ownRow(one, { Meaning: meaning }), { Source: 'owner', Sure: 'you', [LAST_USED]: today }));
  if (book.gone.includes(wordKey(word))) return err('the owner does not want this word');
  const source = `${op.note.split('/', 1)[0] ?? ''}, seen ${today}`;
  return put(book, word, (one) => fillRow(one, { Meaning: meaning, Source: source, Sure: 'text', [LAST_USED]: today }));
};

const apply = (book: RowBook, op: WordOp, { today, problems }: WordFacts): Step => {
  const problem = problems.get(op);
  if (problem !== undefined) return err(problem);
  if (op.op === 'asked') return ok(book);
  if (op.op === 'ignore') return ignore(book, op.word);
  return explain(book, op, today);
};

export const applyWordOps = (start: RowBook, ops: ReadonlyArray<WordOp>, facts: WordFacts): WordsApplied => {
  let book = start;
  const refused: RefusedWord[] = [];
  for (const [at, op] of ops.entries()) {
    const step = apply(book, op, facts);
    if (step.ok) book = step.value;
    else refused.push({ at: at + 1, why: step.error });
  }
  return { book, refused };
};
