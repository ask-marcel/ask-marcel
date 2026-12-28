// The text that a program wrote and no person: messages of codes between computers (EDI), rows of values, names of files. Its
// codes look like short forms, and they are no words of the company.

// The parts of such a message: a mail on it can name them in a normal sentence.
const SEGMENTS = new Set('una unb und une ung unh uno unp uns unt unz bgm dtm nad loc tdt eqd eqn gid gin rff ftx cnt tsr mea pci sgp tmd pia imd moa cux qty isa iea'.split(' '));
export const isSegment = (word: string): boolean => SEGMENTS.has(word.toLowerCase());

const LETTER = /[\p{L}\p{N}]/u;
// The text with no signs before its first and after its last letter or number.
export const withoutEnds = (text: string): string => {
  const signs = [...text];
  const [first, last] = [signs.findIndex((sign) => LETTER.test(sign)), signs.findLastIndex((sign) => LETTER.test(sign))];
  return last === -1 ? '' : signs.slice(first, last + 1).join('');
};

// A letter of a script with no large and small letters: Chinese, Japanese, Arabic. No message of codes has one.
const OTHER_SCRIPT = /\p{Lo}/u;
// The quick look: most lines of a text have none of these signs before another letter or sign.
const MAY_BE_CODE = /[+^~|:*<>{}\\#_,;]\S/;
// One of these signs inside a piece of text with no space.
const SIGN = /[+^~|*<>{}\\_]/;
// What a mail program puts before a subject, with or without a space.
const REPLY = /^(?:re|fwd?|aw|wg|tr|rv|sv|vs):/i;
// "XQZ:ABX": two codes, and not "PO:4500123" or "Topic:TFR".
const CODE = /^(?=.*\p{Lu})[\p{Lu}\p{N}]+$/u;
const isPair = (parts: ReadonlyArray<string>): boolean => parts.length === 2 && parts.every((part) => CODE.test(part));
const isCode = (piece: string): boolean => {
  if (!MAY_BE_CODE.test(piece) || OTHER_SCRIPT.test(piece)) return false;
  const inside = withoutEnds(withoutEnds(piece).replace(REPLY, ''));
  const isRow = [/[,;]/, /:/, /#/].some((sign) => inside.split(sign).length > 2);
  return isRow || SIGN.test(inside) || isPair(inside.split(':'));
};

// A line with nothing in small letters, such as "NAD 92".
const isBare = (line: string): boolean => /\p{Lu}/u.test(line) && !/\p{Ll}|\p{Lo}/u.test(line);
// So many of them, one under the other, are a list of codes.
const LEAST_BARE = 4;
// The places of the lines that are in such a list.
const placesInLists = (lines: ReadonlyArray<string>): ReadonlySet<number> => {
  const places = new Set<number>();
  let run: number[] = [];
  for (const [at, line] of [...lines, ''].entries()) {
    if (isBare(line)) run.push(at);
    else {
      if (run.length >= LEAST_BARE) for (const place of run) places.add(place);
      run = [];
    }
  }
  return places;
};

// The two ends of a block of code: `plainNote` leaves one sign of the three. A block with no end is text.
const FENCE = /^\s*`+[\w+-]*\s*$/;
const placesInBlocks = (lines: ReadonlyArray<string>): ReadonlySet<number> => {
  const fences = lines.flatMap((line, at) => (FENCE.test(line) ? at : []));
  const places = new Set<number>();
  for (let next = 0; next + 1 < fences.length; next += 2) for (let at = fences[next] ?? 0; at <= (fences[next + 1] ?? 0); at += 1) places.add(at);
  return places;
};

// A note is mostly codes when so many of its lines are, and at least half of them.
const LEAST_CODE_LINES = 5;

// Each line of a text, and `own`: what a person can have written in it, with no codes. In a note that is mostly codes, nothing.
export type ReadLine = { readonly line: string; readonly own: string };
export const readLines = (text: string): ReadonlyArray<ReadLine> => {
  const lines = text.split('\n').filter((line) => line.trim() !== '');
  const [blocks, lists] = [placesInBlocks(lines), placesInLists(lines)];
  let codes = 0;
  const read = lines.map((line, at): ReadLine => {
    if (blocks.has(at)) return { line, own: '' };
    if (!lists.has(at) && !MAY_BE_CODE.test(line)) return { line, own: line };
    const pieces = line.trim().split(/\s+/);
    const own = lists.has(at) ? [] : pieces.filter((piece) => !isCode(piece));
    if (own.length * 2 <= pieces.length) codes += 1;
    return { line, own: own.join(' ') };
  });
  return codes >= LEAST_CODE_LINES && codes * 2 >= lines.length ? read.map(({ line }) => ({ line, own: '' })) : read;
};
