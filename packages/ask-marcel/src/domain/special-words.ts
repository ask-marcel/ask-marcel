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

// The text of a note that a person wrote: no front matter, no mark of the program, no code, no address of a page or a mail.
export const plainNote = (note: string): string =>
  note
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replaceAll(/<!--[\s\S]*?-->/g, ' ')
    .replaceAll(/`[^`\n]*`/g, ' ')
    .replaceAll(/\]\([^)\n]*\)/g, '] ')
    .replaceAll(/\S+/g, (word) => (word.includes('@') || word.includes('://') ? ' ' : word));

// A line in capital letters makes each word look like a short form.
const isShouted = (line: string): boolean => line.trim().split(/\s+/).length > 3 && countOf(line, /\p{Lu}/gu) > countOf(line, /\p{Ll}/gu);

// "TFRs" is TFR.
const singular = (word: string): string => (/^\p{Lu}{2,}s$/u.test(word) ? word.slice(0, -1) : word);

const isSpecial = (word: string): boolean => {
  if (word.length < SHORTEST || word.length > LONGEST || countOf(word, /\p{N}/gu) > MOST_DIGITS || KNOWN_TO_ALL.has(word.toLowerCase())) return false;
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

// Each special word of the note one time, by its key, as it is written there.
export const specialWords = (note: string): ReadonlyMap<string, string> => {
  const lines = plainNote(note)
    .split('\n')
    .filter((line) => !isShouted(line));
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
export const longFormOf = (note: string, word: string): string | undefined => {
  const [text, letters] = [plainNote(note), wordKey(word).replaceAll('&', '')];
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
