/*
 * The holders that the copyright lines of a source file name. An author who copies a file of somebody else keeps its
 * copyright line, and the license file of the library often does not name that person.
 *
 * It reads one line at a time, and only looks for a name: code that was copied with no copyright line, or with the name on
 * the next line, is not found here.
 *
 * This is a copy of scripts/copyright-lines.ts of ask-marcel-office-cli, with three patterns written in another way for our lint, because the release that release-pins.json names
 * does not have that file yet. When it does, import the rule from there, as build-package.ts does with PREBUILT, and
 * delete this copy.
 */

// The words that belong to the sign and not to the name: other signs, years, `by`.
const SIGN = /copyright|\(c\)|©/i;
const BEFORE_NAME = /^(?:[\s:,–-]|copyright|\(c\)|©|by\b|\d{4}\b|present\b)+/i;
const YEAR = /\d/;
const COMMENT_START = /^[\s/*#!@<>-]*$|\/\/|\/\*/;
const PORTIONS = /portions\s{1,9}$/i;
// `COPYRIGHT HOLDERS` and `Copyright Notice` are words of a license.
const LICENSE_WORD = /^(?:holders?|owners?|notices?|licen[cs]es?|law)\b/i;
// What can follow the name on its line: the end of the comment, another part, the license.
const AFTER_NAME = /\*\/|\s[|–-]{1,9}\s|;|all rights reserved|\b(?:released|licensed|distributed|MIT|ISC|BSD|Apache)\b/i;
const NOT_A_NAME = /\([^()]{0,80}\)|<[^<>]{0,80}>|https?:\S+/gi;
const YEARS = /\b\d{4}(?:[\s–-]{1,9}present)?\b/gi;

// Words with one space around each: a short name is not found inside a longer word.
const wordsOf = (text: string): string => ` ${text.replaceAll(/[^\p{L}\p{N}]+/gu, ' ').toLowerCase()} `;

export const holderIn = (line: string): string | undefined => {
  const sign = SIGN.exec(line);
  if (sign === null) return undefined;
  const rest = line.slice(sign.index);
  const name = rest.replace(BEFORE_NAME, '');
  const before = rest.slice(0, rest.length - name.length);
  const isLine = YEAR.test(before) || (COMMENT_START.test(line.slice(0, sign.index).replace(PORTIONS, '')) && /^\p{Lu}/u.test(name) && !LICENSE_WORD.test(name));
  if (!isLine) return undefined;
  const parts = name.replaceAll(NOT_A_NAME, ' ').replaceAll(YEARS, ' ').split(AFTER_NAME, 1);
  const holder = wordsOf(parts.join('')).trim();
  return holder === '' ? undefined : holder;
};

// The holders of `code` that `texts` does not name.
export const missingHolders = (code: string, texts: string): ReadonlyArray<string> => {
  const known = wordsOf(texts);
  const holders = code.split('\n').flatMap((line) => holderIn(line) ?? []);
  return [...new Set(holders)].filter((holder) => !known.includes(` ${holder} `));
};
