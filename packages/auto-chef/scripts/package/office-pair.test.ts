import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkOfficePair, officeCopiesOf } from './office-pair.ts';

const root = mkdtempSync(path.join(tmpdir(), 'auto-chef-pair-'));

afterAll(() => rmSync(root, { recursive: true, force: true }));

const DOCS = ['CHANGELOG.md', 'COMMANDS.md', 'README.md', 'USAGE.md'];

const writePackage = (folder: string, version: string, docs: Readonly<Record<string, string>>): void => {
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, 'package.json'), JSON.stringify({ version }));
  for (const [name, text] of Object.entries(docs)) writeFileSync(path.join(folder, name), text);
};

const sameDocs = Object.fromEntries(DOCS.map((name) => [name, `text of ${name}`]));

// A decant clone with its installed read and write packages, and an office clone. `write` gives what differs in the
// write package of decant.
const clones = (
  name: string,
  write: { readonly version?: string; readonly docs?: Readonly<Record<string, string>> } = {}
): { readonly decant: string; readonly office: string } => {
  const [decant, office] = [path.join(root, name, 'decant'), path.join(root, name, 'office')];
  for (const tool of ['read', 'write']) writePackage(path.join(office, tool), '3.0.0', sameDocs);
  const installed = path.join(decant, 'node_modules', '@ask-marcel');
  writePackage(path.join(installed, 'office-read'), '3.0.0', sameDocs);
  writePackage(path.join(installed, 'office-write'), write.version ?? '3.0.0', write.docs ?? sameDocs);
  return { decant, office };
};

describe('the read and write packages inside decant, against the office tools of the package', () => {
  it('are the same when the version and each document of the package are the same', () => {
    const { decant, office } = clones('same');

    expect(officeCopiesOf(decant, office)).toEqual([
      { name: '@ask-marcel/office-read', version: '3.0.0', differs: [] },
      { name: '@ask-marcel/office-write', version: '3.0.0', differs: [] },
    ]);
    expect(checkOfficePair(officeCopiesOf(decant, office), true)).toBeUndefined();
  });

  it('name a different version, and each document that differs or is not there', () => {
    const docs = Object.fromEntries(Object.entries(sameDocs).filter(([name]) => name !== 'USAGE.md'));
    const { decant, office } = clones('other', { version: '1.0.0', docs: { ...docs, 'COMMANDS.md': 'an older list' } });

    expect(officeCopiesOf(decant, office)[1]).toEqual({ name: '@ask-marcel/office-write', version: '1.0.0', differs: ['version', 'COMMANDS.md', 'USAGE.md'] });
  });

  it('stop a release when they differ, and give a warning in another build', () => {
    const { decant, office } = clones('stop', { version: '1.0.0' });
    const message =
      'decant holds other office packages than the office pin: @ask-marcel/office-write 1.0.0 (version). Raise the pins together: decant takes the packages of the office tag first.';

    expect(() => checkOfficePair(officeCopiesOf(decant, office), true)).toThrow(message);
    expect(checkOfficePair(officeCopiesOf(decant, office), false)).toBe(message);
  });
});
