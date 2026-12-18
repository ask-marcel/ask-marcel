import { partsOf } from './reading-items.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';

// The receipt of the readers: one line for each part of each item, in `<run>/reading/read-NN.jsonl`. An item is read
// only when each of its parts has a line with `read: true` and a quote of 3 to 15 words that the program finds in the
// text of that part. The program cannot know what the reader understood, but a reader must open the text to copy it.

export const VERDICTS = ['action', 'decision', 'waiting', 'check', 'done', 'fyi'] as const;
export type Verdict = (typeof VERDICTS)[number];

export type ReceiptLine = {
  readonly id: string;
  readonly part: number;
  readonly read: boolean;
  readonly verdict: Verdict | '';
  readonly reason: string;
  readonly quote: string;
  // The reader asks for a full read of an attachment by the document reader (agents/reader.md).
  readonly attachmentsNeeded: boolean;
};

export type ReadOutcome =
  { readonly read: true; readonly verdict: Verdict; readonly reason: string; readonly attachmentsNeeded: boolean } | { readonly read: false; readonly cause: string };

export const MOST_QUOTE_WORDS = 15;
export const LEAST_QUOTE_WORDS = 3;

const verdictOf = (value: unknown): Verdict | '' => ((VERDICTS as ReadonlyArray<unknown>).includes(value) ? (value as Verdict) : '');

// The lines of the receipt files. A line that is not a JSON object with an id is left out.
export const parseReceiptLines = (text: string): ReadonlyArray<ReceiptLine> =>
  text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => jsonFieldsOf(line))
    .filter((fields) => typeof fields['id'] === 'string' && fields['id'] !== '')
    .map((fields) => ({
      id: String(fields['id']),
      part: typeof fields['part'] === 'number' ? fields['part'] : 1,
      read: fields['read'] === true,
      verdict: verdictOf(fields['verdict']),
      reason: typeof fields['reason'] === 'string' ? fields['reason'] : '',
      quote: typeof fields['quote'] === 'string' ? fields['quote'] : '',
      attachmentsNeeded: fields['attachments'] === 'read-needed',
    }));

// Letters and digits only, in lower case, one space between the words: a quote with other spaces, marks or case is
// still found.
const plain = (text: string): string =>
  text
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export const quoteProblem = (quote: string, text: string): string | undefined => {
  const words = plain(quote)
    .split(' ')
    .filter((word) => word !== '');
  if (words.length < LEAST_QUOTE_WORDS || words.length > MOST_QUOTE_WORDS) return `the quote has ${words.length} words, not ${LEAST_QUOTE_WORDS} to ${MOST_QUOTE_WORDS}`;
  return ` ${plain(text)} `.includes(` ${words.join(' ')} `) ? undefined : 'the quote is not in the text of the item';
};

const PRIORITY: ReadonlyArray<Verdict> = VERDICTS;

const partProblem = (line: ReceiptLine | undefined, text: string, part: number, parts: number): string | undefined => {
  const name = parts === 1 ? 'the item' : `part ${part}/${parts}`;
  if (line === undefined) return `no receipt line for ${name}`;
  if (!line.read) return `the reader did not read ${name}`;
  if (line.verdict === '') return `${name} has no verdict (${VERDICTS.join(', ')})`;
  const quote = quoteProblem(line.quote, text);
  return quote === undefined ? undefined : `${name}: ${quote}`;
};

// What the receipt says of one item. With more than one part, the strongest verdict of the parts is the verdict.
export const outcomeOf = (item: { readonly id: string; readonly text: string }, lines: ReadonlyArray<ReceiptLine>, mostWords: number): ReadOutcome => {
  const texts = partsOf(item.text, mostWords);
  const parts = texts.length === 0 ? [''] : texts;
  const found = parts.map((_, index) => lines.findLast((line) => line.id === item.id && line.part === index + 1));
  const problem = parts.map((text, index) => partProblem(found[index], text, index + 1, parts.length)).find((one) => one !== undefined);
  if (problem !== undefined) return { read: false, cause: problem };
  const valid = found.filter((line): line is ReceiptLine => line !== undefined);
  const verdict = PRIORITY.find((one) => valid.some((line) => line.verdict === one)) ?? 'fyi';
  const reason = valid.find((line) => line.verdict === verdict)?.reason ?? '';
  return { read: true, verdict, reason, attachmentsNeeded: valid.some((line) => line.attachmentsNeeded) };
};
