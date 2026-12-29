// Does a text have a line that looks like a key or a password? Only common forms: it finds many, and never all of them.

const KEYS: ReadonlyArray<RegExp> = [
  /-----BEGIN [A-Z ]{0,40}PRIVATE KEY/,
  /\beyJ[\w-]{10,}\.[\w-]{10,}/,
  /\b(?:gh[oprsu]_|github_pat_|glpat-|npm_|xox[a-z]-|sk-|sk_live_|rk_live_)[\w-]{16,}/,
  /\bAIza[\w-]{35}/,
  /\b(?:AKIA|ASIA)[A-Z\d]{16}\b/,
  /\w{3}8Q~[\w.~-]{30,}/,
  /\b[01]\.A[\w-]{100,}/,
  /\bbearer\s{1,5}[\w.~+/-]{20,}/i,
  // https://name:password@place
  /:\/\/[^\s/:@]{1,100}:[^\s/@]{3,100}@/,
];

const WORDS: ReadonlyArray<RegExp> = [
  /passw(?:or[dt]|d)|passcode|passphrase|pwd|kennwort|wachtwoord/gi,
  /secret|token|(?:api|access|account|private)[ _-]?key/gi,
  /mot de passe|contraseña|senha|密码|密碼|パスワード/gi,
];
// What stands between the word and its value: `:` or `=`, a new cell of a table, or the space after a flag (`--token`).
const SETTING = /^["'*`_]{0,4}(?: is)?\s{0,5}[:=：]["'*`\s]{0,9}/;
const CELL = /^["'*`_]{0,4}\s{0,5}\|["'*`\s]{0,9}/;
const FLAG = /--[a-z-]{0,30}$/i;
const SPACE = /^\s{1,5}/;

const END_MARKS = /["'`*,;.)]{1,5}$/;
// A name of a variable, a gap to fill in, or stars.
const NO_VALUE = /^(?:[$%<{[]|\*+$|x+$|\.+$|(?:none|no|yes|unknown|empty|null|undefined|true|false)$)/i;
// `NEAR`: how many signs on each side of the word count, so that a long line costs no time.
const [SHORTEST, SHORTEST_IN_TEXT, NEAR] = [4, 8, 300];

const isMixed = (value: string): boolean => /\d/.test(value) && /\p{L}/u.test(value);
const wordsIn = (text: string): ReadonlyArray<string> => text.trim().split(/\s+/, 3);
const valueIn = (text: string): string => (wordsIn(text)[0] ?? '').replace(END_MARKS, '');

const isValue = (text: string): boolean => {
  const value = valueIn(text);
  if (NO_VALUE.test(value)) return false;
  return wordsIn(text).length === 1 ? value.length >= SHORTEST : value.length >= SHORTEST_IN_TEXT && isMixed(value);
};
// A glossary has the word "token" too, so only a cell with one word and a digit in it counts.
const isCellValue = (text: string): boolean => wordsIn(text).length === 1 && isMixed(valueIn(text)) && isValue(text);

// `rest`: the line after the word, up to its next table line.
const hasValue = (before: string, rest: string): boolean => {
  const after = (gap: RegExp): string | undefined => {
    const found = gap.exec(rest);
    return found === null ? undefined : rest.slice(found[0].length).split('|', 1)[0];
  };
  const [setting = '', cell = '', argument = ''] = [after(SETTING), after(CELL), FLAG.test(before) ? after(SPACE) : undefined];
  return isValue(setting) || isCellValue(cell) || isValue(argument);
};

const isKeyLine = (line: string): boolean =>
  KEYS.some((key) => key.test(line)) ||
  WORDS.some((word) => line.matchAll(word).some(({ 0: found, index }) => hasValue(line.slice(Math.max(0, index - NEAR), index), line.slice(index + found.length).slice(0, NEAR))));

// The number of the first such line, from 1.
export const keyLineOf = (text: string): number | undefined => {
  const at = text.split('\n').findIndex((line) => isKeyLine(line));
  return at === -1 ? undefined : at + 1;
};
