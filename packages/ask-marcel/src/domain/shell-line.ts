// A command that the plan shows, as a line that the owner or the agent can paste. Each word that is not plain stands between single
// quotes: in double ones, `$` and a backtick still mean something in bash and in PowerShell.

export type Shell = 'sh' | 'powershell';
// The first words of a command, and the shell of this computer.
export type CommandStart = { readonly words: ReadonlyArray<string>; readonly shell: Shell };

const PLAIN: Readonly<Record<Shell, RegExp>> = { sh: /^[\w./:=-]+$/, powershell: /^[\w./:=\\-]+$/ };
// How the shell writes its own quote inside the quotes. PowerShell takes the curly ones for a quote too.
const INSIDE: Readonly<Record<Shell, (word: string) => string>> = {
  sh: (word) => word.replaceAll("'", String.raw`'\''`),
  powershell: (word) => word.replaceAll(/['\u{2018}-\u{201B}]/gu, '$&$&'),
};

const quoted = (word: string, shell: Shell): string => (PLAIN[shell].test(word) ? word : `'${INSIDE[shell](word)}'`);

// PowerShell starts a program between quotes only after `&`.
export const shellLine = (words: ReadonlyArray<string>, shell: Shell): string => {
  const line = words.map((word) => quoted(word, shell)).join(' ');
  return shell === 'powershell' && line.startsWith("'") ? `& ${line}` : line;
};

// As code in Markdown, and where to paste it. A backtick in the line needs a longer mark around it.
export const shownLine = (line: string, shell: Shell): string => {
  const longest = Math.max(0, ...line.matchAll(/`+/g).map(([run]) => run.length));
  const mark = '`'.repeat(longest + 1);
  return `${mark}${line}${mark} in ${shell === 'powershell' ? 'PowerShell' : 'a terminal'}`;
};
