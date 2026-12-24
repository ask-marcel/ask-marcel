// How a person starts a tool that is inside the program of the package, as one line for a terminal. On Windows it is for
// PowerShell: no line with a space in its path works there and in `cmd` too.

type Call = { readonly program: string; readonly tool: string; readonly platform: NodeJS.Platform };

// Each of these signs changes a text between double quotes.
const POSIX_SIGNS = /["$`\\!]/;
// PowerShell also reads the curved quotes as quotes.
const POWERSHELL_SIGNS = /[$`\u{201C}-\u{201E}]/u;
const POWERSHELL_SINGLE = /['\u{2018}-\u{201B}]/gu;

const forPowerShell = (program: string): string => (POWERSHELL_SIGNS.test(program) ? `& '${program.replaceAll(POWERSHELL_SINGLE, (quote) => quote + quote)}'` : `& "${program}"`);

const forShell = (program: string): string => {
  if (!POSIX_SIGNS.test(program)) return `"${program}"`;
  const inside = program.replaceAll("'", String.raw`'\''`);
  return `'${inside}'`;
};

export const toolCallOf = ({ program, tool, platform }: Call): string => `${platform === 'win32' ? forPowerShell(program) : forShell(program)} tool ${tool}`;
