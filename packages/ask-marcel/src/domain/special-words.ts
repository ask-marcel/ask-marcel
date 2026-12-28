import { isSegment, personLines, withoutBlocks, withoutEnds } from './machine-text.ts';

// The words of a note that look like words of the company: short forms (TFR, R&D), words with a capital inside (DevOps)
// and names of projects. Most of them are normal words for somebody: the run drops those.

const LEAST_CAPITALS = 2;
const LONGEST = 12;
const MOST_DIGITS = 2;
// Everybody knows these, in each company.
const KNOWN_TO_ALL = new Set(
  (
    'am api asap aw bcc cc ceo cet cest cfo cto csv cv do doc docx eu eur faq fw fwd fyi gb gbp gmt hr html http https id ii iii iv it jpg json kb mb nb no ok pc pdf pin pm png ' +
    'ppt pptx ps qr re rh rsvp sms sql tbc tbd tr tv ue uk un url us usa usb usd utc vat vip vpn wg wifi www xls xlsx xml zip iphone ipad youtube linkedin whatsapp powerpoint onedrive onenote sharepoint github'
  ).split(' ')
);
const PROJECT = /(?<![\p{L}\p{N}])(?:project|projekt|projet|proyecto|progetto|projeto)\s+([\p{L}\p{N}]+)/giu;
const WORD = /[\p{L}\p{N}]+(?:&[\p{L}\p{N}]+)*/gu;
const STARTS_LARGE = /^\p{Lu}/u;

const countOf = (text: string, letters: RegExp): number => text.matchAll(letters).toArray().length;

// The text with no part from `open` to the next `close`. A part with no end stays. Split and not one pattern: a pattern gets
// very slow on a text with many openings and no end.
const withoutParts = (text: string, open: string, close: string, isInLine: boolean): string => {
  const [first = '', ...others] = text.split(open);
  const rest = others.map((part) => {
    const at = part.indexOf(close);
    const isWhole = at !== -1 && !(isInLine && part.slice(0, at).includes('\n'));
    return isWhole ? part.slice(at + close.length) : part;
  });
  return [first, ...rest].join(' ');
};

// The text of a note that a person wrote: no front matter, no mark of the program, no code, no address of a page or a mail.
export const plainNote = (note: string): string => {
  const text = withoutParts(withoutBlocks(note.replace(/^---\n[\s\S]*?\n---\n/, '')), '<!--', '-->', false);
  return withoutParts(text.replaceAll(/`[^`\n]*`/g, ' '), '](', ')', true).replaceAll(/\S+/g, (word) => (word.includes('@') || word.includes('://') ? ' ' : word));
};

// A line in capital letters makes each word look like a short form.
const isShouted = (line: string): boolean => line.trim().split(/\s+/).length > 3 && countOf(line, /\p{Lu}/gu) > countOf(line, /\p{Ll}/gu);

// "TFRs" is TFR.
const singular = (word: string): string => (/^\p{Lu}{2,}s$/u.test(word) ? word.slice(0, -1) : word);

// Each special word has a capital after its first letter: the quick look first, because a note has many words.
const CAPITAL_INSIDE = /.\p{Lu}/u;
const isSpecial = (word: string): boolean => {
  if (!CAPITAL_INSIDE.test(word) || word.length > LONGEST || countOf(word, /\p{N}/gu) > MOST_DIGITS || KNOWN_TO_ALL.has(word.toLowerCase()) || isSegment(word)) return false;
  const isShort = countOf(word, /\p{Lu}/gu) >= LEAST_CAPITALS && countOf(word, /\p{Ll}/gu) === 0;
  return isShort || /\p{Ll}\p{Lu}/u.test(word);
};

export const wordKey = (word: string): string => word.normalize('NFC').toLowerCase();

const wordsIn = (line: string): ReadonlyArray<string> => {
  const words = (line.match(WORD) ?? []).map((word) => singular(word)).filter((word) => isSpecial(word));
  const projects = Iterator.from(line.matchAll(PROJECT))
    .map(([, name = '']) => name)
    .filter((name) => STARTS_LARGE.test(name))
    .toArray();
  return [...words, ...projects];
};

// `text`: from `plainNote`. Each special word of it one time, by its key: as it is written there, and the lines that have it.
// A number is the same in each line: automatic mails differ only in it.
export type SeenWord = { readonly word: string; readonly lines: ReadonlySet<string> };
export const specialWords = (text: string): ReadonlyMap<string, SeenWord> => {
  const seen = new Map<string, { readonly word: string; readonly lines: Set<string> }>();
  for (const line of personLines(text)) {
    const same = line.replaceAll(/\p{N}+/gu, '0');
    const words = isShouted(line) ? [] : wordsIn(line);
    for (const word of words) {
      const lines = seen.get(wordKey(word))?.lines ?? new Set();
      seen.set(wordKey(word), { word, lines: lines.add(same) });
    }
  }
  return seen;
};

// The small words that a short form leaves out.
const SMALL = new Set('a an the of for and to in on de du des la le les et en der die das und für von del di da e y o do dos das'.split(' '));
const isSmall = (word: string): boolean => SMALL.has(word.toLowerCase());
const partsOf = (text: string): ReadonlyArray<string> => text.trim().split(/\s+/);
const initialsOf = (words: ReadonlyArray<string>): string =>
  words
    .filter((word) => !isSmall(word))
    .map((word) => word.slice(0, 1).toLowerCase())
    .join('');

// A sign between a short form and its words: "TFR = …", "TFR means …", "…, or TFR".
const AFTER = /^(?:[(=:–—-]|(?:means|stands for|is short for|steht für|bedeutet|signifie|veut dire|significa)\s)/iu;
const BEFORE = /(?:[(=:–—-]|, (?:or|oder|ou|o))$/iu;
const LETTER = /[\p{L}\p{N}]/u;
// With fewer letters, some words fit by chance.
const LEAST_NEAR = 3;

// The words from the start (or up to the end) of a text whose first letters are the short form.
const fitting = (words: ReadonlyArray<string>, letters: string, from: 'start' | 'end'): ReadonlyArray<string> | undefined =>
  Array.from({ length: letters.length * 2 }, (_, at) => (from === 'start' ? words.slice(0, at + 1) : words.slice(-1 - at))).find(
    (some) => initialsOf(some) === letters && !isSmall(some[0] ?? '') && !isSmall(some.at(-1) ?? '')
  );

// Words in the same line with no sign between them: only when each one starts with a capital letter.
const nearIn = (line: string, word: string, letters: string): ReadonlyArray<string> | undefined => {
  if (letters.length < LEAST_NEAR) return undefined;
  const words = partsOf(line);
  const isName = (one: string): boolean => one !== word && (isSmall(one) || STARTS_LARGE.test(one));
  return words.map((_word, at) => fitting(words.slice(at, at + letters.length * 2), letters, 'start')).find((some) => some?.every((one) => isName(one)));
};

type Words = ReadonlyArray<string> | undefined;
const wordsBefore = (text: string, letters: string): Words => {
  const sign = BEFORE.exec(text)?.[0];
  return sign === undefined ? undefined : fitting(partsOf(text.slice(0, -sign.length)), letters, 'end');
};
const wordsAfter = (text: string, letters: string): Words => {
  const sign = AFTER.exec(text)?.[0];
  return sign === undefined
    ? undefined
    : fitting(
        partsOf(
          text
            .slice(sign.length)
            .split(/[),.;]/, 1)
            .join('')
        ),
        letters,
        'start'
      );
};
// `before` and `after`: the text on the two sides of the word, up to the next place where it stands.
const beside = (before: string, after: string, letters: string): Words =>
  LETTER.test(before.slice(-1)) || LETTER.test(after.slice(0, 1)) ? undefined : (wordsBefore(before.trimEnd(), letters) ?? wordsAfter(after.trimStart(), letters));

// What the word means, when a line has the words for it and their first letters are the short form. A text that explains it
// in another way is for the run to read.
export const longFormOf = (text: string, word: string): string | undefined => {
  const letters = wordKey(word).replaceAll('&', '');
  const lines = text
    .replaceAll('**', '')
    .split('\n')
    .filter((line) => line.includes(word));
  const signed = lines.flatMap((line) => {
    const parts = line.split(word);
    return parts.slice(1).map((after, at) => beside(parts[at] ?? '', after, letters));
  });
  const found = [...signed, ...lines.map((line) => nearIn(line, word, letters))].find((words) => words !== undefined);
  return found === undefined ? undefined : withoutEnds(found.join(' '));
};

const tokensOf = (text: string): ReadonlyArray<string> => wordKey(text).match(/[\p{L}\p{N}]+/gu) ?? [];
// Where the words of `part` stand in `all`.
const placesOf = (all: ReadonlyArray<string>, part: ReadonlyArray<string>): ReadonlyArray<number> =>
  all.flatMap((_word, at) => (part.every((one, next) => all[at + next] === one) ? at : []));
// "TFR is the short form of a technical file review" has 6 words between the two.
const MOST_BETWEEN = 6;
const isBeside = (sentence: string, word: ReadonlyArray<string>, meaning: ReadonlyArray<string>): boolean => {
  const all = tokensOf(sentence);
  const [words, meanings] = [placesOf(all, word), new Set(placesOf(all, meaning))];
  // Only the few places around each word: a sentence can have both very often.
  const steps = Array.from({ length: MOST_BETWEEN + 1 }, (_, between) => between);
  return words.some((at) => steps.some((between) => meanings.has(at + word.length + between) || meanings.has(at - meaning.length - between)));
};

// Why a text (from `plainNote`) does not explain the word: undefined when it does. The meaning must be there in the same
// words. It stands in one sentence with the word, or its first letters are the short form.
export const meaningProblem = (text: string, word: string, meaning: string): string | undefined => {
  const [all, words, meanings] = [tokensOf(text), tokensOf(word), tokensOf(meaning)];
  if (words.length === 0 || placesOf(all, words).length === 0) return 'the note does not have this word';
  if (meanings.length === 0 || placesOf(all, meanings).length === 0) return 'the note does not have the meaning in these words';
  if (meanings.every((one) => words.includes(one))) return 'the meaning is the word itself';
  if (initialsOf(meanings) === words.join('')) return undefined;
  const isNear = text.split(/[.!?;]\s|\n\s*\n/).some((sentence) => isBeside(sentence, words, meanings));
  return isNear ? undefined : 'the word and the meaning do not stand together in the note: ask the owner';
};
