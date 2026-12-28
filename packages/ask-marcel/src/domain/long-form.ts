import { withoutEnds } from './machine-text.ts';
import { initialsOf, isSmall, partsOf, wordKey } from './special-words.ts';

// The meaning of a short form, when a line explains it with a sign and with words whose first letters are the short form.

// The signs between the two, the surest first. `says`: "TFR = …", "TFR means …". `bracket`: "Technical File Review (TFR)".
// `maybe`: a dash, a colon, "or", a quote can also stand in a normal sentence: "we sent the TFR - they found rules".
type Sign = 'says' | 'bracket' | 'maybe';
type Signs = ReadonlyArray<readonly [Sign, RegExp]>;
const NEXT: Signs = [
  ['says', /^(?:[([（]?\s?[=＝]|(?:means|stands for|is short for|refers to|steht für|bedeutet|signifie|veut dire|significa)\s)/iu],
  ['bracket', /^[([（]/u],
  ['maybe', /^(?:->|[:：–—/→-]|is\s)/iu],
];
const LAST: Signs = [
  ['says', /[([（]?\s?[=＝]$/u],
  // "(short: TFR)", "(the TFR)"
  ['bracket', /[([（]\s?(?:(?:short|kurz|the|or)\b:?\s?)?["“„«]?$/iu],
  ['maybe', /(?:->|[:：–—"“„«/→-]|, (?:or|oder|ou|o))$/iu],
];
// After a short form in brackets they end, or a comma, another short form or a number comes: "(TFR, version 2)", "(TFR no. 12)".
const CLOSED = /^["”“»]?\s?[)\]），,;/\d]/u;
const NUMBER = /^(?:number|no|nr)\b/i;
const COLON = /[:：–—-]$/u;
const PART_END = /[()[\],.;）]/;
const LETTER = /[\p{Lu}\p{Ll}\p{Lt}\p{N}]/u;
const STARTS_LARGE = /^\p{Lu}/u;
// With fewer letters, some words fit by chance.
const LEAST_SURE = 3;

type Words = ReadonlyArray<string>;
// The words from the start (or up to the end) of a text whose first letters are the short form.
const fitting = (words: Words, letters: string, from: 'start' | 'end'): Words | undefined =>
  Array.from({ length: letters.length * 2 }, (_, at) => (from === 'start' ? words.slice(0, at + 1) : words.slice(-1 - at))).find(
    (some) => initialsOf(some) === letters && !isSmall(some[0] ?? '') && !isSmall(some.at(-1) ?? '')
  );

const isName = (words: Words): boolean => words.every((one) => isSmall(one) || STARTS_LARGE.test(one));
// `isWhole`: no other word is in the brackets. `isLine`: only the short form, the sign and these words are in the line.
type Fit = { readonly sign: Sign; readonly words: Words; readonly isWhole: boolean; readonly isLine: boolean };

// Two letters fit too often: "we pay against the invoice (AI)". So a dash needs a line of its own ("QA - Quality Assurance"), with
// capital letters and no small word. With brackets the words are a name such as "Terms of Payment", or they have no small word;
// after the short form, they also fill the brackets. The "&" of "R&D" stands for a small word, so it counts as a letter.
const isMeant = ({ sign, words, isWhole, isLine }: Fit, word: string): boolean => {
  if (sign === 'says') return true;
  const isLong = word.length >= LEAST_SURE;
  const hasNoSmall = words.every((one) => !isSmall(one));
  if (sign === 'maybe') return isLong ? isLine || isName(words) : isLine && isName(words) && hasNoSmall;
  return isLong || isName(words) || (isWhole && hasNoSmall);
};

type Found = { readonly sign: Sign; readonly length: number };
const signIn = (text: string, signs: Signs): Found | undefined =>
  signs.flatMap(([sign, pattern]) => pattern.exec(text)?.map((part) => ({ sign, length: part.length })) ?? []).at(0);

const lettersOf = (word: string): string => wordKey(word).replaceAll('&', '');
const wordsBefore = (before: string, after: string, word: string): Words | undefined => {
  const found = signIn(before, LAST);
  if (found === undefined || (found.sign === 'bracket' && !CLOSED.test(after) && !NUMBER.test(after))) return undefined;
  const all = partsOf(before.slice(0, -found.length));
  const words = fitting(all, lettersOf(word), 'end');
  if (words === undefined) return undefined;
  const isLine = words.length === all.length && !LETTER.test(after) && COLON.test(before);
  return isMeant({ sign: found.sign, words, isWhole: true, isLine }, word) ? words : undefined;
};
const wordsAfter = (before: string, after: string, word: string): Words | undefined => {
  const found = signIn(after, NEXT);
  if (found === undefined) return undefined;
  const [part = ''] = after.slice(found.length).split(PART_END, 1);
  const all = partsOf(part);
  const words = fitting(all, lettersOf(word), 'start');
  if (words === undefined) return undefined;
  const isWhole = words.length === all.length;
  return isMeant({ sign: found.sign, words, isWhole, isLine: isWhole && before === '' }, word) ? words : undefined;
};
// `before` and `after`: the text on the two sides of the word, up to the next place where it stands.
const beside = (before: string, after: string, word: string): Words | undefined => {
  if (LETTER.test(before.slice(-1)) || LETTER.test(after.slice(0, 1))) return undefined;
  const [left, right] = [before.trimEnd(), after.trimStart()];
  return wordsBefore(left, right, word) ?? wordsAfter(left, right, word);
};

// `请看Technical`: a Chinese text has no space before a Latin word.
const GLUED = /(\p{Lo})(?=\p{Lu}|\p{Ll})/gu;
// The sign of a list before a line: "- ", "2. ", "a) ", "- [ ] ".
const LIST_SIGN = /^[\s>#*•-]*(?:\[[ x]\]\s)?(?:(?:\d+|[a-z])[.)]\s)?\s*/i;
// Two cells beside each other in a row of a table are a line of their own: "TFR: Technical File Review".
const rowsIn = (line: string): Words => {
  const cells = line
    .split('|')
    .map((cell) => cell.trim())
    .filter((cell) => cell !== '');
  return cells.length > 1 ? cells.slice(1).map((cell, at) => `${cells[at] ?? ''}: ${cell}`) : cells;
};
const MARKS = /["“”„«»'*_]/g;
// The line as it is, and with "TFR" in the place of "“TFR”", "_TFR_" and "TFRs".
const formsOf = (line: string, word: string): Words => [line, line.replaceAll(MARKS, '').replaceAll(`${word}s`, () => word)];

// A text that explains the word in another way is for the run to read.
export const longFormOf = (text: string, word: string): string | undefined => {
  const found = text
    .replaceAll('**', '')
    .split('\n')
    .filter((line) => line.includes(word))
    .flatMap((line) => rowsIn(line))
    .flatMap((line) => formsOf(line.replace(LIST_SIGN, '').replaceAll(GLUED, '$1 '), word))
    .flatMap((line) => {
      const parts = line.split(word);
      return parts.slice(1).map((after, at) => beside(parts[at] ?? '', after, word));
    })
    .find((words) => words !== undefined);
  return found === undefined ? undefined : withoutEnds(found.join(' '));
};
