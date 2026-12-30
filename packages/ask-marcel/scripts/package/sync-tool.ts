/*
 * What this version needs from ask-marcel-office-sync. The build looks for it in the sources of the sync tool, and stops when a part is
 * not there exactly once, or when the option is not there: a package with an older sync tool would bring no mail.
 *
 *   runBodyChild                 The sync tool converts the bodies of mails in a program of its own, which it can stop
 *                                (`src/infra/body-child.ts`). The package has no such file, so its entry runs this (one-exe.ts).
 *   askMarcelSyncBodyChild       The words of the entry that start it. A sync tool that does not read them starts another program.
 *   NO_BODY_PROGRAM              What it prints when that program does not start. It then converts without it, so only these words tell
 *                                the smoke test (smoke-mail.ts).
 *   not-read                     The sign in the problem file for mail that an update did not come to (src/domain/waiting-mail.ts). A plan of
 *                                this version is silent about such mail with a sync tool that does not write it.
 *   --time-limit                 The option of the small update (src/use-cases/small-fetch.ts). A sync tool that does not know it
 *                                refuses each small update.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const NO_BODY_PROGRAM = 'the program that converts messages does not start';
const BODY_CHILD = path.join('src', 'infra', 'body-child.ts');
const isOnce = (count: number): boolean => count === 1;
type Part = { readonly what: string; readonly only?: string; readonly fits: (count: number) => boolean };
const PARTS: ReadonlyArray<Part> = [
  { what: 'export const runBodyChild =', only: BODY_CHILD, fits: isOnce },
  { what: '.askMarcelSyncBodyChild', fits: isOnce },
  { what: NO_BODY_PROGRAM, fits: isOnce },
  { what: "waits: 'not-read'", fits: (count) => count > 0 },
  { what: "'--time-limit'", fits: (count) => count > 0 },
];

const isCode = (file: string): boolean => file.endsWith('.ts') && !file.endsWith('.test.ts');

// The full path of the file with the program for the bodies, in the repository of ask-marcel-office-sync at `repository`.
export const bodyChildOf = (repository: string): string => {
  const files = readdirSync(path.join(repository, 'src'), { recursive: true, encoding: 'utf8' })
    .filter((file) => isCode(file))
    .map((file) => path.join('src', file));
  const texts = files.map((file) => ({ file, text: readFileSync(path.join(repository, file), 'utf8') }));
  for (const { what, only, fits } of PARTS) {
    const count = texts.reduce((sum, { file, text }) => sum + (only === undefined || only === file ? text.split(what).length - 1 : 0), 0);
    if (!fits(count)) throw new Error(`ask-marcel-office-sync has "${what}" ${count} times in its code: this version of Ask Marcel needs another version of it`);
  }
  return path.join(repository, BODY_CHILD);
};
