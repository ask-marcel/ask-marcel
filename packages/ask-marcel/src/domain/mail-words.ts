import { withoutMarks } from './mail-marks.ts';

// The words of a mail body with no formatting. The snapshot of a draft and the store can give one text in two forms:
// bold or plain, another mark for a list, escaped signs. Only a change of the words is a change of the owner.
export type MailLine = { readonly line: string; readonly words: string };

const ESCAPED = /\\([!-/:-@[-`{-~])/g;
const HARD_BREAK = /\\$/;
// The next four read a line of `plainOf`: one space at most between two signs.
// Also the line below the head of a table, and an empty head.
const NO_WORDS = /^[-_*|: ]*$/;
const BULLET = /^\\?[-*+•·▪◦‣–] /;
const HEADING = /^#{1,6} /;
const NUMBER = /^(\d{1,3})\\?[.)] /;

const plainOf = (line: string): string => withoutMarks(line.replace(HARD_BREAK, '')).replaceAll(/\s+/g, ' ').trim();
const unescaped = (text: string): string => text.replaceAll(ESCAPED, '$1');

// The lines with words in them.
const linesOf = (text: string): ReadonlyArray<string> =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => !NO_WORDS.test(plainOf(line)));

// After the name in a signature: the end of the line, or a sign before the function.
const AFTER_NAME = /^\s?(?:$|[|,/(])/;

const looksSigned = (line: string, signature: string): boolean => {
  if (signature !== '' && line.startsWith(signature)) return true;
  const [words, name] = [unescaped(plainOf(line)), unescaped(plainOf(signature))];
  return name !== '' && words.startsWith(name) && AFTER_NAME.test(words.slice(name.length));
};

// The words of a line with no formatting: no heading, no mark of a list.
const NO_NUMBER = '';
const wordsOf = (line: string, numberOf: (digits: string) => string): string => {
  const text = plainOf(line).replace(HEADING, '').replace(BULLET, '');
  return unescaped(text.replace(NUMBER, (_mark, digits: string) => numberOf(digits)));
};

const bareWords = (line: string): string => wordsOf(line, () => NO_NUMBER);

// The head of a quoted mail: a line "From:" with two more lines of that form, a line such as "--- Original message ---",
// or a line such as "On Monday, Ann wrote:".
const FROM = /^(?:From|De|Von|Da|Van|Fra|Från|发件人|寄件者) ?[:：]/i;
const LABEL = /^\p{L}[\p{L} ]{0,20}[:：]/u;
const WROTE = /(?:wrote|a écrit|escribió|ha scritto|schrieb .{1,80}) ?:$/i;

const isQuoteHead = (lines: ReadonlyArray<string>, at: number): boolean => {
  const [first = '', second = '', third = ''] = lines.slice(at, at + 3).map((line) => plainOf(line));
  const isDivider = first.startsWith('---') && first.endsWith('---');
  return isDivider || WROTE.test(first) || (FROM.test(first) && LABEL.test(second) && LABEL.test(third));
};

// The text of the mail now, up to the signature. The text of the draft has no signature, so the signature comes after
// the last line that both have. A line of the text can look like it ("**Owner Name** (IT): send the form"), so the last
// such line is the signature. A quoted mail can hold an older one: the lines above it are read first.
// A line that names an address and ends with a colon starts a quote in each language.
const namesWriter = (line: string): boolean => line.includes('@') && /[:：]$/.test(line);
// The text of a mail above its first quoted or forwarded part. For a proof: so one line that only looks like a quote head
// is enough.
export const aboveQuote = (text: string): string => {
  const lines = text.split('\n');
  const isHead = (line: string, at: number): boolean => /^\s*>/.test(line) || FROM.test(plainOf(line)) || namesWriter(plainOf(line)) || isQuoteHead(lines, at);
  const quote = lines.findIndex((line, at) => isHead(line, at));
  return quote === -1 ? text : lines.slice(0, quote).join('\n');
};

const unsigned = (now: ReadonlyArray<string>, draft: ReadonlyArray<string>, signature: string): ReadonlyArray<string> => {
  const words = new Set(draft.map((line) => bareWords(line)));
  const signatureIn = (lines: ReadonlyArray<string>): number => {
    const shared = lines.findLastIndex((line) => words.has(bareWords(line)));
    return lines.findLastIndex((line, at) => at > shared && looksSigned(line, signature));
  };
  const quote = now.findIndex((line, at) => isQuoteHead(now, at) && !words.has(bareWords(line)));
  const above = quote === -1 ? -1 : signatureIn(now.slice(0, quote));
  const end = above === -1 ? signatureIn(now) : above;
  return end === -1 ? now : now.slice(0, end);
};

const numbersOf = (lines: ReadonlyArray<string>): ReadonlySet<number> => new Set(lines.flatMap((line) => Number(NUMBER.exec(plainOf(line))?.[1] ?? Number.NaN) || []));

// The number at the start of a line is the mark of a list when the text also has each number before it, from 1 to 2 or
// more. "10. December" alone is a date.
const isListOf = (numbers: ReadonlySet<number>, last: number): boolean => numbers.has(2) && Array.from({ length: last }, (_, index) => index + 1).every((one) => numbers.has(one));

// The lines of the draft and of the mail now, each with its words. The numbers of a list count only when both texts have
// numbers.
export const comparableLines = (before: string, after: string, signature: string): readonly [ReadonlyArray<MailLine>, ReadonlyArray<MailLine>] => {
  const old = linesOf(before);
  const now = unsigned(linesOf(after), old, signature);
  const [oldNumbers, nowNumbers] = [numbersOf(old), numbersOf(now)];
  const withWords = (lines: ReadonlyArray<string>, own: ReadonlySet<number>, other: ReadonlySet<number>): ReadonlyArray<MailLine> => {
    const drop = new Set([...own].filter((one) => other.size === 0 && isListOf(own, one)));
    return lines.map((line) => ({ line, words: wordsOf(line, (digits) => (drop.has(Number(digits)) ? NO_NUMBER : `${digits}. `)) }));
  };
  return [withWords(old, oldNumbers, nowNumbers), withWords(now, nowNumbers, oldNumbers)];
};
