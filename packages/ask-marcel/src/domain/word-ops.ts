import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import { jsonFieldsOf } from './utilities/json-fields.ts';
import { plainText } from './utilities/plain-text.ts';

// What the run found out, or what the owner said, about words of the company: the file of `words --input`.

// `meaning`: a note of the copy explains the word. `confirm`: the owner said it.
// `ignore`: a normal word, or one that the owner does not want: it does not come back. `asked`: the owner was asked today.
export type WordOp =
  | { readonly op: 'meaning'; readonly word: string; readonly meaning: string; readonly note: string }
  | { readonly op: 'confirm'; readonly word: string; readonly meaning: string }
  | { readonly op: 'ignore'; readonly word: string }
  | { readonly op: 'asked'; readonly word: string };

type Fields = Readonly<Record<string, unknown>>;
type Checked = Result<WordOp, string>;

const LONGEST_WORD = 40;
const LONGEST_MEANING = 120;
// A note of the three sources, from the folder of the copy, with no way out of it.
const NOTE = /^(?:Mailbox|Chats|Calendar)\/.+\.md$/;
const isNote = (note: unknown): note is string => typeof note === 'string' && NOTE.test(note) && !note.split(/[/\\]/).includes('..');

const textIn = (raw: Fields, field: string, longest: number): Result<string, string> => {
  const value = raw[field];
  const text = typeof value === 'string' ? plainText(value, longest + 1) : '';
  return text === '' || text.length > longest ? err(`${field} must be a text of at most ${longest} letters`) : ok(text);
};

const meaningOf = (raw: Fields, word: string): Checked => {
  const [meaning, note] = [textIn(raw, 'meaning', LONGEST_MEANING), raw['note']];
  if (!meaning.ok) return meaning;
  return isNote(note) ? ok({ op: 'meaning', word, meaning: meaning.value, note }) : err('note must be the path of a note in Mailbox, Chats or Calendar of the copy');
};
const confirmOf = (raw: Fields, word: string): Checked => {
  const meaning = textIn(raw, 'meaning', LONGEST_MEANING);
  return meaning.ok ? ok({ op: 'confirm', word, meaning: meaning.value }) : meaning;
};

const OPERATIONS: ReadonlyMap<unknown, (raw: Fields, word: string) => Checked> = new Map([
  ['meaning', meaningOf],
  ['confirm', confirmOf],
  ['ignore', (_raw: Fields, word: string): Checked => ok({ op: 'ignore', word })],
  ['asked', (_raw: Fields, word: string): Checked => ok({ op: 'asked', word })],
]);

const operationOf = (raw: Fields): Checked => {
  const read = OPERATIONS.get(raw['op']);
  if (read === undefined) return err('op must be meaning, confirm, ignore or asked');
  const word = textIn(raw, 'word', LONGEST_WORD);
  return word.ok ? read(raw, word.value) : word;
};

// All the operations, or the first one that is not in order: then nothing is changed.
export const parseWordOps = (text: string): Result<ReadonlyArray<WordOp>, string> => {
  const { operations } = jsonFieldsOf(text);
  if (!Array.isArray(operations) || operations.length === 0) return err('the file must be {"operations": [...]} with one operation or more');
  const read = operations.map((raw) => operationOf(new Object(raw) as Fields));
  const wrong = read.findIndex((one) => !one.ok);
  const problem = read[wrong];
  if (problem !== undefined && !problem.ok) return err(`operation ${wrong + 1}: ${problem.error}`);
  return ok(read.flatMap((one) => (one.ok ? one.value : [])));
};
