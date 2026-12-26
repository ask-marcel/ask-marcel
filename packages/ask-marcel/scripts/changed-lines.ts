// The changed lines of each changed file, for the mutation check of .github/workflows/ci.yml, which
// covers only them. It reads the files on stdin, one a line, as `mutate-changed.sh` finds them, compares
// the working tree with the commit it is given, and prints one word for each file with a changed line:
//
//   src/domain/a.ts:3-5+9-9+20^     lines 3 to 5 and line 9 are new, and lines went out after line 20
//
// A new file has all its lines. A file that only moved has none, so it is left out.
//
//   bun run scripts/changed-lines.ts <commit> < files

export type Span = readonly [from: number, to: number];

// `gaps`: the lines after which lines went out and none came in.
export type Changed = { readonly path: string; readonly spans: ReadonlyArray<Span>; readonly gaps: ReadonlyArray<number> };

// Stryker takes one value of paths joined by commas and reads each as a glob, so a path with another
// sign in it would be mutated in part or not at all, without a word.
const PLAIN_PATH = /^[\w./-]+$/;

const SPAN = /^(\d+)-(\d+)$/;
const GAP = /^(\d+)\^$/;

export const wordOf = ({ path, spans, gaps }: Changed): string => {
  const parts = [...spans.map(([from, to]) => `${from}-${to}`), ...gaps.map((gap) => `${gap}^`)];
  return `${path}:${parts.join('+')}`;
};

// `undefined` for a word that `wordOf` does not write.
export const changedOf = (word: string): Changed | undefined => {
  const colon = word.indexOf(':');
  const path = word.slice(0, colon);
  const parts = word.slice(colon + 1).split('+');
  if (colon < 1 || !PLAIN_PATH.test(path) || parts.some((part) => !(SPAN.test(part) || GAP.test(part)))) return undefined;
  return {
    path,
    spans: parts.flatMap((part) => Array.from(part.matchAll(new RegExp(SPAN, 'g')), ([, from, to]): Span => [Number(from), Number(to)])),
    gaps: parts.flatMap((part) => Array.from(part.matchAll(new RegExp(GAP, 'g')), ([, after]) => Number(after))),
  };
};

const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;

const hunkOf = (line: string): { readonly from: number; readonly count: number } | undefined => {
  const found = HUNK.exec(line);
  return found === null ? undefined : { from: Number(found[1]), count: Number(found[2] ?? 1) };
};

// Reads `git diff -U0`. Only its headers start with `diff --git ` and `@@ `: a line of a file starts
// with a plus, a minus or a backslash. The path is the one of the first `+++`, which comes before the lines
// of the file. The first header has the old name too, and cannot be cut in two when a name has a space.
export const changedIn = (diff: string): ReadonlyArray<Changed> =>
  `\n${diff}`
    .split('\ndiff --git ')
    .slice(1)
    .map((section) => {
      const rows = section.split('\n');
      const hunks = rows.map((line) => hunkOf(line)).filter((hunk) => hunk !== undefined);
      return {
        path: rows.find((row) => row.startsWith('+++ b/'))?.slice('+++ b/'.length) ?? '',
        spans: hunks.filter(({ count }) => count > 0).map(({ from, count }): Span => [from, from + count - 1]),
        gaps: hunks.filter(({ count }) => count === 0).map(({ from }) => from),
      };
    })
    .filter(({ path, spans, gaps }) => path !== '' && spans.length + gaps.length > 0);

const git = (args: ReadonlyArray<string>): string => {
  const ran = Bun.spawnSync(['git', '-c', 'core.quotePath=false', ...args], { stderr: 'inherit' });
  if (ran.exitCode !== 0) throw new Error(`git ${args[0] ?? ''} ended with exit ${ran.exitCode}`);
  return ran.stdout.toString();
};

// Whatever this computer set for `git diff`, the output has the form that `changedIn` reads.
const DIFF = ['diff', '-U0', '-M', '--no-color', '--no-ext-diff', '--no-textconv', '--relative', '--src-prefix=a/', '--dst-prefix=b/', '--diff-filter=ACMR'];

// A file that git does not know yet is in no diff: all its lines are new.
const wholeOf = async (path: string): Promise<Changed> => {
  const text = await Bun.file(path).text();
  return { path, spans: [[1, text.split('\n').length]], gaps: [] };
};

const main = async (base: string | undefined): Promise<number> => {
  const read = await Bun.stdin.text();
  const files = read.split('\n').filter((line) => line !== '');
  const odd = files.filter((path) => !PLAIN_PATH.test(path));
  if (base === undefined || odd.length > 0) {
    console.error(base === undefined ? 'usage: changed-lines.ts <commit> < files' : `changed-lines: Stryker cannot take these paths as they are: ${odd.join(' ')}`);
    return 1;
  }
  const untracked = new Set(git(['ls-files', '--others', '--exclude-standard']).split('\n'));
  const whole = await Promise.all(files.filter((path) => untracked.has(path)).map((path) => wholeOf(path)));
  const known = changedIn(git([...DIFF, base])).filter(({ path }) => files.includes(path));
  const words = [...known, ...whole].toSorted((a, b) => a.path.localeCompare(b.path)).map((one) => wordOf(one));
  for (const word of words) console.log(word);
  return 0;
};

const run = async (): Promise<void> => {
  process.exitCode = await main(process.argv[2]);
};

if (import.meta.main) await run();
