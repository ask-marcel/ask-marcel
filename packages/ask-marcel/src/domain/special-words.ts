// The words of a note that look like words of the company: short forms (TFR, R&D), words with a capital inside (DevOps)
// and names of projects. Most of them are normal words for somebody: the run drops those.

const SHORTEST = 2;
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
  const text = withoutParts(note.replace(/^---\n[\s\S]*?\n---\n/, ''), '<!--', '-->', false);
  return withoutParts(text.replaceAll(/`[^`\n]*`/g, ' '), '](', ')', true).replaceAll(/\S+/g, (word) => (word.includes('@') || word.includes('://') ? ' ' : word));
};

// A line in capital letters makes each word look like a short form.
const isShouted = (line: string): boolean => line.trim().split(/\s+/).length > 3 && countOf(line, /\p{Lu}/gu) > countOf(line, /\p{Ll}/gu);

// "TFRs" is TFR.
const singular = (word: string): string => (/^\p{Lu}{2,}s$/u.test(word) ? word.slice(0, -1) : word);

// Each special word has a capital after its first letter: the quick look first, because a note has many words.
const CAPITAL_INSIDE = /.\p{Lu}/u;
const isSpecial = (word: string): boolean => {
  if (!CAPITAL_INSIDE.test(word) || word.length < SHORTEST || word.length > LONGEST || countOf(word, /\p{N}/gu) > MOST_DIGITS || KNOWN_TO_ALL.has(word.toLowerCase())) return false;
  const isShort = countOf(word, /\p{Lu}/gu) >= SHORTEST && countOf(word, /\p{Ll}/gu) === 0;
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

// `text`: from `plainNote`. Each special word of it one time, by its key, as it is written there.
export const specialWords = (text: string): ReadonlyMap<string, string> => {
  const lines = text.split('\n').filter((line) => !isShouted(line));
  return new Map(lines.flatMap((line) => wordsIn(line)).map((word) => [wordKey(word), word]));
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

// The words just before `(TFR)`, or in `TFR (…)`, when their first letters are the short form. A text that explains it in
// another way is for the run to read.
export const longFormOf = (text: string, word: string): string | undefined => {
  const letters = wordKey(word).replaceAll('&', '');
  const before = text
    .split(`(${word})`)
    .slice(0, -1)
    .map((part) => partsOf(part.split('\n').at(-1) ?? ''))
    .flatMap((words) => Array.from({ length: letters.length * 2 }, (_, at) => words.slice(-1 - at)));
  const inside = text
    .split(`${word} (`)
    .slice(1)
    .map((rest) => partsOf(rest.split(')', 1)[0] ?? ''));
  const found = [...before, ...inside].find((words) => initialsOf(words) === letters && !isSmall(words[0] ?? ''));
  return found?.join(' ');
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
