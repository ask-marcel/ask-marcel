/*
 * ask-marcel-office-sync holds its own copy of the office packages read and write (its `vendor/` folder), and the program holds the
 * office tools of the office pin too. A release must not hold two versions that nobody tested as a pair.
 *
 * The check compares the version and the documents of each package: the build has no other file that is in both the
 * installed package and the office clone. A change of the code only, with no line in the changelog, is not seen.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const NOT_INSTALLED = 'not installed';

// `differs`: 'version', and each document that is not the same in the office clone, or 'not installed' for a package that
// is not there. Empty for a true copy.
export type OfficeCopy = { readonly name: string; readonly version: string; readonly differs: ReadonlyArray<string> };

const DOCS = ['CHANGELOG.md', 'COMMANDS.md', 'README.md', 'USAGE.md'];

const textOf = (file: string): string | undefined => (existsSync(file) ? readFileSync(file, 'utf8') : undefined);
const versionOf = (folder: string): string => {
  const manifest = JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8')) as { readonly version?: unknown };
  return String(manifest.version);
};

export const officeCopiesOf = (sync: string, office: string): ReadonlyArray<OfficeCopy> =>
  ['read', 'write'].map((tool) => {
    const name = `@ask-marcel/office-${tool}`;
    const [copy, source] = [path.join(sync, 'node_modules', name), path.join(office, tool)];
    if (!existsSync(path.join(copy, 'package.json'))) return { name, version: NOT_INSTALLED, differs: [NOT_INSTALLED] };
    const version = versionOf(copy);
    const docs = DOCS.filter((doc) => textOf(path.join(copy, doc)) !== textOf(path.join(source, doc)));
    return { name, version, differs: [...(version === versionOf(source) ? [] : ['version']), ...docs] };
  });

const reasonOf = (copy: OfficeCopy): string => (copy.version === NOT_INSTALLED ? `${copy.name} (${NOT_INSTALLED})` : `${copy.name} ${copy.version} (${copy.differs.join(', ')})`);

const INSTALL = 'Install the locked packages of ask-marcel-office-sync first (bun install --frozen-lockfile).';
const RAISE = 'Raise the pins together: ask-marcel-office-sync takes the packages of the office tag first.';

// Stops a release run whose copies differ. Another build goes on with the message as a warning, so that a rehearsal
// works before the pins are raised. No message for a true pair.
export const checkOfficePair = (copies: ReadonlyArray<OfficeCopy>, isRelease: boolean): string | undefined => {
  const other = copies.filter((copy) => copy.differs.length > 0);
  if (other.length === 0) return undefined;
  const advice = other.some((copy) => copy.version === NOT_INSTALLED) ? INSTALL : RAISE;
  const message = `ask-marcel-office-sync holds other office packages than the office pin: ${other.map((copy) => reasonOf(copy)).join('; ')}. ${advice}`;
  if (isRelease) throw new Error(message);
  return message;
};
