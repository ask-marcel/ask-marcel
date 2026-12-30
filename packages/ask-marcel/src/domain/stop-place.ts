// Where ask-marcel-office-sync was when its time was over. It prints a line for each start and wait of a source, and one in each minute of a long
// one (ask-marcel-office-sync `docs/run.md`): `still: <time> mailbox 3/40, reading message 37 of 275`. These lines have no name in them.
const SORTS: ReadonlySet<unknown> = new Set(['start:', 'still:', 'wait:', 'busy:']);
const WORDS: ReadonlyMap<string, string> = new Map([
  ['mailbox', 'your mail'],
  ['calendar', 'your calendar'],
  ['chats', 'your chats'],
  ['todo', 'your tasks'],
  ['sources', 'your sources'],
]);

type Progress = { readonly kind: string; readonly at: string };
const progressIn = (line: string): Progress | undefined => {
  const words = line.trim().split(' ');
  const [sort, time, kind, ...rest] = words;
  if (words.length < 3 || !SORTS.has(sort) || Number.isNaN(Date.parse(time))) return undefined;
  return { kind: kind.replace(',', ''), at: sort === 'still:' && rest.length > 0 ? `, at ${rest.join(' ')}` : '' };
};

// The reason of a stop, with the source and the item that it was at, when the output says it.
export const stopWords = (message: string, output?: string): string => {
  const last = output
    ?.split('\n')
    .map((line) => progressIn(line))
    .findLast((found) => found !== undefined);
  if (last === undefined) return message;
  const what = WORDS.get(last.kind) ?? `the source ${last.kind}`;
  return `${message}, while it read ${what}${last.at}`;
};
