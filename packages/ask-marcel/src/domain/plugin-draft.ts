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
const QUOTES = /["'`*]/g;
// The start of the usual keys, and an address with a password in it.
const KEYS: ReadonlyArray<RegExp> = [/\beyJ[\w-]{10}|\bsk-[\w-]{16}|\bAKIA[A-Z\d]{16}/, /\bgh[a-z]_\w{20}|\bgithub_pat_\w{20}|\bxox[a-z]-[\w-]{10}/, /:\/\/[^\s/:@]+:[^\s/@]+@/];
// A sign that the owner cannot see: he would say yes to a text that is not the one that he read. The two joiners inside
// the words of some languages stay out of it.
const INVISIBLE = /[^\P{C}\t\n\r\u{200C}\u{200D}]|[\u{115F}\u{1160}\u{2028}\u{2029}\u{3164}\u{FFA0}]/u;

const linesWhere = (text: string, isFound: (line: string) => boolean): ReadonlyArray<number> => text.split('\n').flatMap((line, at) => (isFound(line) ? at + 1 : []));
const inLines = (lines: ReadonlyArray<number>, message: string): ReadonlyArray<string> => (lines.length === 0 ? [] : [`${message} (line ${lines.join(', ')})`]);

const isSecret = (line: string): boolean => SECRETS.some((secret) => secret.test(line.replaceAll(QUOTES, ''))) || KEYS.some((key) => key.test(line));
const isHidden = (line: string): boolean => INVISIBLE.test(line);

export type DraftFacts = { readonly text: string; readonly needsProof: boolean; readonly overLimit: ReadonlyArray<OverLimit>; readonly program: string | undefined };

// What the owner must hear before his yes, and the agent repairs first when it can.
export const warningsOf = ({ text, needsProof, overLimit, program }: DraftFacts): ReadonlyArray<string> => [
  ...inLines(linesWhere(text, isSecret), 'this looks like a password or a key: a plugin must not hold one'),
  ...inLines(linesWhere(text, isHidden), 'there are signs that nobody can see: take them out, so that the owner reads the whole text'),
  ...(needsProof ? ['there is no line "- **Proof:** ...": a run cannot show that it used this plugin'] : []),
  ...overLimit.map(({ file, size, limit }) =>
    file === 'plugins' ? `all plugins together have ${size} bytes, more than ${limit}` : `the text has ${size} bytes, more than ${limit}`
  ),
  ...(program === undefined ? [] : [program]),
];
