// How a person starts a tool that is inside the program of the package, as one line for a terminal. On Windows it is for
// PowerShell: no line with a space in its path works there and in `cmd` too.

// `words`: what stands between the program and its command. The package for Bun has some there.
type Program = { readonly program: string; readonly words?: ReadonlyArray<string>; readonly platform: NodeJS.Platform };
type Call = Program & { readonly tool: string };

// Each of these signs changes a text between double quotes.
const POSIX_SIGNS = /["$`\\!]/;
// PowerShell also reads the curved quotes as quotes.
const POWERSHELL_SIGNS = /[$`\u{201C}-\u{201E}]/u;
const POWERSHELL_SINGLE = /['\u{2018}-\u{201B}]/gu;

const forPowerShell = (word: string): string => (POWERSHELL_SIGNS.test(word) ? `'${word.replaceAll(POWERSHELL_SINGLE, (quote) => quote + quote)}'` : `"${word}"`);

const forShell = (word: string): string => {
  if (!POSIX_SIGNS.test(word)) return `"${word}"`;
  const inside = word.replaceAll("'", String.raw`'\''`);
  return `'${inside}'`;
};

export const programCallOf = ({ program, words = [], platform }: Program): string => {
  const line = [program, ...words].map((word) => (platform === 'win32' ? forPowerShell(word) : forShell(word))).join(' ');
  return platform === 'win32' ? `& ${line}` : line;
};

export const toolCallOf = ({ tool, ...program }: Call): string => `${programCallOf(program)} tool ${tool}`;
