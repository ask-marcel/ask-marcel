// How many words the owner reads in a text of the plan: no bar of a table, no address of a link. A language with no spaces
// between its words needs the word list of the runtime: a count by spaces sees one word in a whole Chinese sentence.

// An address can have pairs of brackets, as the name of a file "offer (1).pdf" has.
const LINK = /\[([^[\]]*)\]\((?:[^()]|\([^()]*\))*\)/g;
const IS_WORD = /[\p{L}\p{N}]/u;
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const SEGMENTS = new Intl.Segmenter('und', { granularity: 'word' });

// A link is one part also when its name has no spaces: a cut inside it would break it.
const IS_LINK = /^\[[^[\]]*\]\((?:[^()]|\([^()]*\))*\)$/;
const partsOf = (piece: string): ReadonlyArray<string> => (NO_SPACES.test(piece) && !IS_LINK.test(piece) ? Array.from(SEGMENTS.segment(piece), ({ segment }) => segment) : [piece]);

const countIn = (text: string): number =>
  text
    .split(/\s+/)
    .flatMap((piece) => partsOf(piece))
    .filter((part) => IS_WORD.test(part)).length;

// The text with the name of each link and no address.
export const withNoLinks = (text: string): string => text.replaceAll(LINK, '$1');

export const readerWords = (text: string): number => countIn(withNoLinks(text));

// The pieces that a cut can fall between: a link, a word or a space.
const piecesOf = (text: string): ReadonlyArray<string> => text.split(/(\[[^[\]]*\]\((?:[^()]|\([^()]*\))*\)|\s+)/).flatMap((piece) => partsOf(piece));

const withClosedBold = (text: string): string => (text.split('**').length % 2 === 0 ? `${text}**` : text);

export const cutWords = (text: string, limit: number): string => {
  if (readerWords(text) <= limit) return text;
  let [kept, count] = ['', 0];
  for (const piece of piecesOf(text)) {
    count += readerWords(piece);
    if (count > limit) break;
    kept += piece;
  }
  return `${withClosedBold(kept.trimEnd())}…`;
};
