// Takes the marks of formatting out of one line of markdown, in one pass: a line with very many open marks stays fast.
type Mark = { readonly at: number; readonly mark: string; readonly opens: boolean; readonly closes: boolean };

const isSpace = (char: string): boolean => char.trim() === '';
const isWord = (char: string): boolean => /[\p{L}\p{N}]/u.test(char);

// A mark is open until the next one of the same form that can close it. A mark with no partner is text.
const withoutPairs = (line: string, marks: ReadonlyArray<Mark>): string => {
  const open = new Map<string, Mark>();
  const paired: Mark[] = [];
  for (const one of marks) {
    const start = open.get(one.mark);
    if (start !== undefined && one.closes) {
      paired.push(start, one);
      open.delete(one.mark);
    } else if (start === undefined && one.opens) open.set(one.mark, one);
  }
  const cuts = paired.toSorted((left, right) => left.at - right.at);
  const starts = [0, ...cuts.map(({ at, mark }) => at + mark.length)];
  return starts.map((from, index) => line.slice(from, cuts[index]?.at)).join('');
};

const around = (line: string, found: RegExpExecArray): { readonly before: string; readonly after: string } => ({
  before: line.slice(0, found.index).slice(-1),
  after: line.charAt(found.index + found[0].length),
});

// Bold can start and end in a word.
const boldIn = (line: string): ReadonlyArray<Mark> =>
  Array.from(line.matchAll(/\*\*/g), (found) => {
    const { before, after } = around(line, found);
    return { at: found.index, mark: found[0], opens: before !== '\\' && !isSpace(after), closes: before !== '\\' && !isSpace(before) };
  });

// One sign around a word is formatting only at the edge of the word: `5*3*2` and `rate_2027_v1` stay as they are.
const italicIn = (line: string): ReadonlyArray<Mark> =>
  Array.from(line.matchAll(/[*_]+/g), (found) => {
    const { before, after } = around(line, found);
    return { at: found.index, mark: found[0], opens: before !== '\\' && !isWord(before) && !isSpace(after), closes: before !== '\\' && !isSpace(before) && !isWord(after) };
  });

const bareLink = (address: string): string => address.replace(/^mailto:/, '').replace(/\/$/, '');

// A link whose text is its own address is the address. A link with another text keeps both.
const withoutOwnLinks = (line: string): string =>
  line
    .replaceAll(/<((?:https?:\/\/|mailto:)[^\s<>]+)>/g, (_link, address: string) => address.replace(/^mailto:/, ''))
    .replaceAll(/\[([^\][]+)\]\(([^\s()]+)\)/g, (link, text: string, address: string) => {
      const [shown, target] = [bareLink(text.replaceAll('\\', '')), bareLink(address)];
      return [shown, `http://${shown}`, `https://${shown}`].includes(target) ? text : link;
    });

export const withoutMarks = (line: string): string => {
  const links = withoutOwnLinks(line);
  const plain = withoutPairs(links, boldIn(links));
  return withoutPairs(plain, italicIn(plain));
};
