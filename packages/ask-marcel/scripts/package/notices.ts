/*
 * The two license files of each zip: LICENSE of Ask Marcel, and THIRD-PARTY-NOTICES.txt with the text of each library
 * that is inside the program. The licenses of the libraries (MIT, ISC, BSD, Apache) ask for their text in every copy.
 *
 * What is inside comes from the bundler: its report names each file that it packed for this platform. The text comes
 * from the package itself. notice-pins.json has the rest, each text with its address and its SHA-256:
 *   runtime     Bun, which is in the program, and the libraries inside Bun, for one version of Bun
 *   libraries   a package that publishes no text
 *   inside      the code of others in a file of a package, bundled or copied by hand
 *   spellings   a holder of a copyright line that the texts of one library name in another spelling, with the reason
 *
 * The office CLI has a list of the same kind (PREBUILT of its scripts/third-party-notices.ts), and
 * ask-marcel-office-sync has the texts for its two bundled office packages (vendor/licenses/): the build reads both
 * from the pinned repositories (notice-texts.ts).
 *
 * The build stops when a text is missing, a license is not on the list below, a pin is for another version, or a
 * package holds a bundled file, or a copyright line, that its texts do not cover.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

export const NOTICES = 'THIRD-PARTY-NOTICES.txt';

export type Notice = { readonly name: string; readonly license: string; readonly text: string; readonly code?: string; readonly inside?: string };
type PackedInput = { readonly bytesInOutput: number };
export type BuildReport = { readonly outputs: Readonly<Record<string, { readonly inputs: Readonly<Record<string, PackedInput>> }>> };

const LIBRARY_LICENSES = ['MIT', 'MIT-0', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'Zlib'];
// Bun links these too. LGPL: the LICENSE.md of Bun says how to build Bun again with a changed library.
const RUNTIME_LICENSES = [...LIBRARY_LICENSES, 'LGPL-2.0-or-later', 'LGPL-2.1-or-later', 'IJG', 'Unicode-3.0', 'Apache-2.0 WITH LLVM-exception'];

const bare = (license: string): string => license.replace(/^\(([^()]*)\)$/, '$1');

// Accepted by the owner for the code of others inside one library: the error messages of a W3C draft in domino. This license
// allows copies with its copyright line and its address, and no changes.
const isAccepted = ({ license, inside }: Notice): boolean => license === 'W3C-Document' && inside === '@mixmark-io/domino';

// `A OR B` lets us choose, `A AND B` needs both. A form with both is refused: a person must look at it.
const isAllowed = (license: string, allowed: ReadonlyArray<string>): boolean => {
  const plain = bare(license);
  if (plain.includes(' OR ')) return !plain.includes(' AND ') && plain.split(' OR ').some((one) => allowed.includes(one));
  return plain.split(' AND ').every((one) => allowed.includes(one));
};

const LIBRARY_FOLDER = /^.*\/node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/;

// Each library folder with its files whose code is in the program. `from` is the folder of the build.
export const packedLibraries = (report: BuildReport, from: string): ReadonlyMap<string, ReadonlyArray<string>> => {
  const inputs = Object.values(report.outputs).flatMap((output) => Object.entries(output.inputs));
  const files = inputs.filter(([, { bytesInOutput }]) => bytesInOutput > 0).map(([file]) => path.resolve(from, file).replaceAll('\\', '/'));
  return Map.groupBy(
    files.filter((file) => LIBRARY_FOLDER.test(file)),
    (file) => LIBRARY_FOLDER.exec(file)?.[0] ?? ''
  );
};

const LICENSE_FILE = /^(?:licen[cs]e|copying|notice)/i;

export const cleanText = (text: string): string => text.replaceAll('\r\n', '\n').trim();

export const publishedText = (folder: string): string =>
  readdirSync(folder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && LICENSE_FILE.test(entry.name))
    .map((entry) => entry.name)
    .toSorted((a, b) => a.localeCompare(b, 'en'))
    .map((name) => cleanText(readFileSync(path.join(folder, name), 'utf8')))
    .join('\n\n');

const LINE = '-'.repeat(80);
const sectionOf = ({ name, license, text, code }: Notice): string => {
  const address = code === undefined ? '' : `Its code: ${code}\n\n`;
  return `${LINE}\n${name} (${bare(license)})\n${LINE}\n\n${address}${text}\n`;
};

const INTRO = `The program in bin/ holds the code of the libraries below, and Bun, which runs it.
Each one is under its own license, which follows. Ask Marcel itself is under the
license in the file LICENSE.

The parts for the sign-in are not inside the program. They are in
bin/node_modules/playwright and bin/node_modules/playwright-core, each with its
files LICENSE, NOTICE and ThirdPartyNotices.txt. There is no browser in this
package: the sign-in uses the browser of the computer.
`;

// The zip for Bun has no Bun in it. Its bundler writes a few helper lines of its own above our code.
const BUN_INTRO = `The files in bin/program/ hold the code of the libraries below. Each one is under its
own license, which follows. Ask Marcel itself is under the license in the file LICENSE.
Bun is not in this package. Its bundler made these files, and put a few lines of Bun in them.

The parts for the sign-in are in bin/node_modules/playwright and
bin/node_modules/playwright-core, each with its files LICENSE, NOTICE and
ThirdPartyNotices.txt. There is no browser in this package: the sign-in uses the
browser of the computer.
`;

const problemsOf = (notices: ReadonlyArray<Notice>, allowed: ReadonlyArray<string>): ReadonlyArray<string> =>
  notices.flatMap((notice) => [
    ...(notice.text === '' ? [`no license text of ${notice.name}`] : []),
    ...(isAllowed(notice.license, allowed) || isAccepted(notice) ? [] : [`the license of ${notice.name} is not on the list: ${notice.license}`]),
  ]);

const fileText = (intro: string, libraries: ReadonlyArray<Notice>, runtime: ReadonlyArray<Notice>): string => {
  const problems = [
    ...(libraries.length === 0 ? ['the bundler names no library in the program'] : []),
    ...(runtime.length === 0 ? ['there is no text of Bun'] : []),
    ...problemsOf(libraries, LIBRARY_LICENSES),
    ...problemsOf(runtime, RUNTIME_LICENSES),
  ];
  if (problems.length > 0) throw new Error(`${NOTICES}: ${problems.join('; ')}`);
  const once = new Map(libraries.map((one) => [one.name, one])).values().toArray();
  const byName = once.toSorted((a, b) => a.name.localeCompare(b.name, 'en'));
  return [intro, ...[...byName, ...runtime].map((one) => sectionOf(one))].join('\n');
};

// The file, with the libraries in the order of their names, then Bun with its libraries.
export const noticesText = (libraries: ReadonlyArray<Notice>, runtime: ReadonlyArray<Notice>): string => fileText(INTRO, libraries, runtime);

// The same for the zip for Bun. Of the runtime, only the text of Bun itself.
export const bunNoticesText = (libraries: ReadonlyArray<Notice>, runtime: ReadonlyArray<Notice>): string =>
  fileText(
    BUN_INTRO,
    libraries,
    runtime.filter(({ name }) => name.startsWith('Bun '))
  );

const PLAYWRIGHT_FILES = ['playwright', 'playwright-core'].flatMap((name) => ['LICENSE', 'NOTICE', 'ThirdPartyNotices.txt'].map((file) => `bin/node_modules/${name}/${file}`));

const isThere = (file: string): boolean => existsSync(file) && readFileSync(file, 'utf8').trim() !== '';

// No package without its license files, whichever job makes the zip.
export const checkLicenseFiles = (stage: string): void => {
  const missing = ['LICENSE', NOTICES, ...PLAYWRIGHT_FILES].filter((file) => !isThere(path.join(stage, file)));
  if (missing.length > 0) throw new Error(`the package has no ${missing.join(', ')}`);
};
