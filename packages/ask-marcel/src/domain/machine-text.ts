// The text that a program wrote and no person: messages of codes between computers (EDI), rows of values, names of files. Its
// codes look like short forms, and they are no words of the company.

// The parts of such a message: a mail on it can name them in a normal sentence.
const SEGMENTS = new Set('una unb und une ung unh uno unp uns unt unz bgm dtm nad loc tdt eqd eqn gid gin rff ftx cnt tsr mea pci sgp tmd pia imd moa cux qty isa iea'.split(' '));
export const isSegment = (word: string): boolean => SEGMENTS.has(word.toLowerCase());

const LETTER = /[\p{L}\p{N}]/u;
// The text with no signs before its first and after its last letter or number.
export const withoutEnds = (text: string): string => {
  const signs = [...text];
  const last = signs.findLastIndex((sign) => LETTER.test(sign));
  return last === -1
    ? ''
    : signs
        .slice(
          signs.findIndex((sign) => LETTER.test(sign)),
          last + 1
        )
        .join('');
};

// One of these signs inside a piece of text with no space, or two commas or semicolons.
const SIGN = /[+^~|:*<>{}\\#_]/;
const isCode = (piece: string): boolean => {
  const inside = withoutEnds(piece);
  return SIGN.test(inside) || inside.split(/[,;]/).length > 2;
};
const piecesOf = (line: string): ReadonlyArray<string> => line.split(/\s+/).filter((piece) => piece !== '');

// A line with nothing in small letters, such as "NAD 92".
const isBare = (line: string): boolean => /\p{L}/u.test(line) && !/\p{Ll}/u.test(line);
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

// A block of code between two lines of three signs. A block with no end is text.
const BLOCK = '```';
export const withoutBlocks = (text: string): string => {
  const parts = text.split(BLOCK);
  return parts.filter((_part, at) => at % 2 === 0 || at === parts.length - 1).join('\n');
};

// A note is mostly codes when so many of its lines are, and at least half of them.
const LEAST_CODE_LINES = 5;

// The lines that a person can have written, with no codes in them. A note that is mostly codes has none.
export const personLines = (text: string): ReadonlyArray<string> => {
  const lines = text.split('\n').filter((line) => line.trim() !== '');
  const lists = placesInLists(lines);
  const read = lines.map((line, at) => {
    const pieces = piecesOf(line);
    const own = lists.has(at) ? [] : pieces.filter((piece) => !isCode(piece));
    return { own: own.join(' '), isMostlyCode: own.length * 2 <= pieces.length };
  });
  const codes = read.filter(({ isMostlyCode }) => isMostlyCode).length;
  if (codes >= LEAST_CODE_LINES && codes * 2 >= lines.length) return [];
  return read.map(({ own }) => own).filter((line) => line !== '');
};
