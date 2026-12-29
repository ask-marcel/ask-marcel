import { createHash } from 'node:crypto';
import type { OverLimit } from './memory-limits.ts';
import type { ApprovedFile } from './plugin-approval.ts';

// A plugin text that the owner has not said yes to yet. The agent shows him this text, and the yes counts only for exactly
// this text: the fingerprint ties the two together.

// The hash of a plugin text, the same as the one of its file.
export const hashOfText = (text: string): string => createHash('sha256').update(text).digest('hex');

// One word for all that a yes covers: the plugin file and each program file that its command names.
const FINGERPRINT_LENGTH = 16;
export const fingerprintOf = (files: ReadonlyArray<ApprovedFile>): string => hashOfText(JSON.stringify(files.map(({ path, hash }) => [path, hash]))).slice(0, FINGERPRINT_LENGTH);

// A name such as `password`, then `:` or `=`, then a value in one piece. "Password mails are urgent" has none.
const SECRETS: ReadonlyArray<RegExp> = [
  /(?:pass(?:word|wd|wort|phrase)|\bpwd)\s*[:=]\s*\S{6}/i,
  /(?:mot de passe|contrase[nñ]a|wachtwoord)\s*[:=]\s*\S{6}/i,
  /(?:token|secret|(?:api|client)[ _-]?key)\s*[:=]\s*\S{6}/i,
];
// "The password is ...", with a digit in the value: "the password is missing" has none.
const TOLD_SECRET = /(?:password|passwort|mot de passe|contrase[nñ]a|wachtwoord|token|secret|api key)\s+(?:is|ist|est|es)\s+(?=\S*\d)\S{6}/i;
const QUOTES = /["'`*]/g;
// The start of the usual keys, and an address with a password in it.
const KEYS: ReadonlyArray<RegExp> = [
  /\beyJ[\w-]{10}|\bsk-[\w-]{16}|\bAKIA[A-Z\d]{16}/,
  /\bgh[a-z]_\w{20}|\bgithub_pat_\w{20}|\bxox[a-z]-[\w-]{10}/,
  /\bAIza[\w-]{20}|:\/\/[^\s/:@]+:[^\s/@]+@/,
];
// A sign that the owner cannot see: he would say yes to a text that is not the one that he read. The two joiners inside
// the words of some languages stay out of it, and the sign that gives a picture its colours.
const JOINERS = /[\u{200C}\u{200D}]/gu;
const PICTURE_COLOURS = /(\p{Extended_Pictographic})\u{FE0F}/gu;
const INVISIBLE = /[^\P{C}\t\r]|[\p{Default_Ignorable_Code_Point}\u{2028}\u{2029}\u{2800}]/u;
// A carriage return that ends no line: a screen can write the words after it over the words before it.
const LONE_RETURN = /\r(?!$)/;
// So much empty space that the words after it stand outside the window.
const LONG_SPACE = /\s{40}/;
const EMPTY_LINES = 3;

const linesWhere = (text: string, isFound: (line: string, at: number, lines: ReadonlyArray<string>) => boolean): ReadonlyArray<number> =>
  text.split('\n').flatMap((line, at, lines) => (isFound(line, at, lines) ? at + 1 : []));
const inLines = (lines: ReadonlyArray<number>, message: string): ReadonlyArray<string> => (lines.length === 0 ? [] : [`${message} (line ${lines.join(', ')})`]);

const isSecret = (line: string): boolean => [...SECRETS, TOLD_SECRET].some((secret) => secret.test(line.replaceAll(QUOTES, ''))) || KEYS.some((key) => key.test(line));
const isHidden = (line: string): boolean => LONE_RETURN.test(line) || INVISIBLE.test(line.replaceAll(JOINERS, '').replaceAll(PICTURE_COLOURS, '$1'));
// A line with nothing but joiners looks empty too.
const withoutJoiners = (line: string): string => line.replaceAll(JOINERS, '').trimEnd();
const isEmpty = (line: string): boolean => withoutJoiners(line) === '';
const isFar = (line: string, at: number, lines: ReadonlyArray<string>): boolean =>
  LONG_SPACE.test(withoutJoiners(line)) || (!isEmpty(line) && at >= EMPTY_LINES && lines.slice(at - EMPTY_LINES, at).every((one) => isEmpty(one)));

// What no plugin text may hold, for the draft of the owner and for a catalogue: a password, and what a reader does not see.
export const faultsOf = (text: string): ReadonlyArray<string> => [
  ...inLines(linesWhere(text, isSecret), 'this looks like a password or a key: a plugin must not hold one'),
  ...inLines(linesWhere(text, isHidden), 'there are signs that nobody can see: take them out, so that the owner reads the whole text'),
  ...inLines(linesWhere(text, isFar), 'there are words after a long empty space or after empty lines, where the owner does not see them: take the space out'),
];

// Is a plugin of this name switched off, and does the one in the plugins folder have a text that the owner did not say yes to?
export type DraftPlaces = { readonly isSwitchedOff: boolean; readonly hidesChange: boolean };
export type DraftFacts = {
  readonly text: string;
  readonly needsProof: boolean;
  readonly overLimit: ReadonlyArray<OverLimit>;
  readonly program: string | undefined;
  readonly places: DraftPlaces;
};

// What the owner must hear before his yes, and the agent repairs first when it can.
export const warningsOf = ({ text, needsProof, overLimit, program, places }: DraftFacts): ReadonlyArray<string> => [
  ...faultsOf(text),
  ...(needsProof ? ['there is no line "- **Proof:** ...": a run cannot show that it used this plugin'] : []),
  ...overLimit.map(({ file, size, limit }) =>
    file === 'plugins' ? `all plugins together have ${size} bytes, more than ${limit}` : `the text has ${size} bytes, more than ${limit}`
  ),
  ...(program === undefined ? [] : [program]),
  ...(places.isSwitchedOff ? ['a plugin of this name is switched off, in .marcel/plugins-off/: ask the owner if he wants that one again, or give this one another name'] : []),
  ...(places.hidesChange ? ['the plugin in .marcel/plugins/ has a text with no yes: this draft would take its place, so show the owner that text too'] : []),
];
