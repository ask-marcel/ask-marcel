import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

// The marketplace file at the root of the repository, for an install of the skill text by the app itself. It must name
// the skill folder, or an app installs nothing. An app gives a new copy only when the version changes, so a version that
// does not move hides each change.
const ROOT = path.join(import.meta.dir, '..', '..', '..');
const textOf = (...parts: ReadonlyArray<string>): string => readFileSync(path.join(ROOT, ...parts), 'utf8');

type Entry = { readonly name: string; readonly source: string; readonly version?: string; readonly skills: ReadonlyArray<string> };
type Marketplace = { readonly name: string; readonly owner: { readonly name: string }; readonly plugins: ReadonlyArray<Entry> };

const marketplace = JSON.parse(textOf('.claude-plugin', 'marketplace.json')) as Marketplace;
const [entry] = marketplace.plugins;

describe('the marketplace file', () => {
  it('offers one plugin, the skill auto-chef, under the name of the project and of no person', () => {
    expect([marketplace.name, marketplace.owner]).toEqual(['ask-marcel', { name: 'ask-marcel' }]);
    expect(marketplace.plugins).toHaveLength(1);
    expect(entry?.name).toBe('ask-marcel-auto-chef');
  });

  // With the skill folder as the source, the app also loads the briefs of its agents/ folder as agents of its own.
  it('gives the skill folder as the only component, from the root of the repository', () => {
    expect([entry?.source, entry?.skills]).toEqual(['./', ['./skills/ask-marcel-auto-chef']]);
    expect(textOf('skills', 'ask-marcel-auto-chef', 'SKILL.md')).toContain(`\nname: ${entry?.name}\n`);
    // Each other key could bring a hook, a server or an agent into the app, with no file of its own.
    expect(Object.keys(entry ?? {}).filter((key) => key !== 'version')).toEqual(['name', 'source', 'description', 'license', 'repository', 'skills']);
    expect(Object.keys(marketplace)).toEqual(['name', 'description', 'owner', 'plugins']);
    for (const folder of ['agents', 'commands', 'hooks']) expect([folder, existsSync(path.join(ROOT, folder))]).toEqual([folder, false]);
  });

  // get-tools.ps1 pins no signer until the certificate exists, so no release can be there: the commit is the version.
  it('has no version before the first release, and later the one of the package and of the skill, or none', () => {
    const { version } = JSON.parse(textOf('packages', 'auto-chef', 'package.json')) as { readonly version: string };
    const isBefore = textOf('skills', 'ask-marcel-auto-chef', 'get-tools.ps1').includes("$SignerSubjectSha256 = ''");

    expect(isBefore ? [undefined] : [undefined, version]).toContain(entry?.version);
    expect(textOf('skills', 'ask-marcel-auto-chef', 'SKILL.md')).toContain(`version: "${version}"`);
  });

  it('says to its user that it is in test, and that the program comes only after the first release', () => {
    const readme = textOf('README.md');

    expect(entry).toMatchObject({ description: expect.stringMatching(/^In test\..*after the first release\.$/) });
    expect(readme).toContain('Do not use it before the first release: `get-tools.ps1` downloads nothing before then.');
    expect(readme).toContain('copies this whole repository into its cache, and loads only the one skill of it');
  });

  it('comes with an install text that says what to do when no program is there', () => {
    expect(textOf('skills', 'ask-marcel-auto-chef', 'INSTALL.md')).toContain('or a marketplace copied the skill text, with no `bin/`');
  });
});
