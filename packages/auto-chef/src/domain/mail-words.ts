// The words of a mail body with no formatting. The snapshot of a draft and the store can give one text in two forms:
// bold or plain, another mark for a list, escaped signs. Only a change of the words is a change of the owner.
export type MailLine = { readonly line: string; readonly words: string };

const BOLD = /(?<!\\)\*\*(?=\S)(.+?)(?<=[^\s\\])\*\*/g;
// One sign around a word is formatting only at the edge of the word: `5*3*2` and `rate_2027_v1` stay as they are.
const ITALIC = /(?<![\p{L}\p{N}\\*_])([*_]{1,2})(?=[^\s*_])(.+?)(?<=[^\s\\*_])\1(?![\p{L}\p{N}*_])/gu;
const ESCAPED = /\\([!-/:-@[-`{-~])/g;
const HARD_BREAK = /\\$/;
// The next four read a line of `plainOf`: one space at most between two signs.
const NO_WORDS = /^[-_* ]*$/;
const BULLET = /^\\?[-*+•·▪◦‣–] /;
const HEADING = /^#{1,6} /;
const NUMBER = /^(\d{1,3})\\?[.)] /;

const plainOf = (line: string): string => line.replace(HARD_BREAK, '').replaceAll(BOLD, '$1').replaceAll(ITALIC, '$2').replaceAll(/\s+/g, ' ').trim();
const unescaped = (text: string): string => text.replaceAll(ESCAPED, '$1');

const linesOf = (text: string): ReadonlyArray<string> => text.split('\n').map((line) => line.trim());

// After the name in a signature: the end of the line, or a sign before the function. A task such as
// "**Owner Name** sends the offer" is text of the mail.
const AFTER_NAME = /^\s?(?:$|[|,/(])/;

const isSignature = (line: string, signature: string): boolean => {
  if (signature !== '' && line.startsWith(signature)) return true;
  const [words, name] = [unescaped(plainOf(line)), unescaped(plainOf(signature))];
  return name !== '' && words.startsWith(name) && AFTER_NAME.test(words.slice(name.length));
};

const bodyOf = (text: string, signature: string): ReadonlyArray<string> => {
  const lines = linesOf(text);
  const end = lines.findIndex((line) => isSignature(line, signature));
  return end === -1 ? lines : lines.slice(0, end);
};

const numbersOf = (lines: ReadonlyArray<string>): ReadonlySet<number> => new Set(lines.flatMap((line) => Number(NUMBER.exec(plainOf(line))?.[1] ?? Number.NaN) || []));

// The number at the start of a line is the mark of a list when the text also has each number before it, from 1 to 2 or
// more. "10. December" alone is a date.
const isListOf = (numbers: ReadonlySet<number>, last: number): boolean => numbers.has(2) && Array.from({ length: last }, (_, index) => index + 1).every((one) => numbers.has(one));

// `drop`: the numbers of a list that the other text writes with no number. With numbers in both texts, a number counts.
const wordsOf = (line: string, drop: ReadonlySet<number>): string => {
  const plain = plainOf(line);
  if (NO_WORDS.test(plain)) return '';
  const text = plain.replace(HEADING, '').replace(BULLET, '');
  return unescaped(text.replace(NUMBER, (_mark, digits: string) => (drop.has(Number(digits)) ? '' : `${digits}. `)));
};

// The lines of two mail bodies up to the signature, each with its words. A line with no words is left out.
export const comparableLines = (before: string, after: string, signature: string): readonly [ReadonlyArray<MailLine>, ReadonlyArray<MailLine>] => {
  const [old, now] = [bodyOf(before, signature), bodyOf(after, signature)];
  const [oldNumbers, nowNumbers] = [numbersOf(old), numbersOf(now)];
  const withWords = (lines: ReadonlyArray<string>, own: ReadonlySet<number>, other: ReadonlySet<number>): ReadonlyArray<MailLine> => {
    const drop = new Set([...own].filter((one) => other.size === 0 && isListOf(own, one)));
    return lines.map((line) => ({ line, words: wordsOf(line, drop) })).filter(({ words }) => words !== '');
  };
  return [withWords(old, oldNumbers, nowNumbers), withWords(now, nowNumbers, oldNumbers)];
};
