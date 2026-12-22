import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

// The marketplace file at the root of the repository, for an install of the skill text by the app itself. It must name
// the skill folder and the version of the package, or an app installs nothing, or never sees a new version.
const ROOT = path.join(import.meta.dir, '..', '..', '..');
const textOf = (...parts: ReadonlyArray<string>): string => readFileSync(path.join(ROOT, ...parts), 'utf8');

type Entry = { readonly name: string; readonly source: string; readonly version: string; readonly skills: ReadonlyArray<string> };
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
    for (const folder of ['agents', 'commands', 'hooks']) expect([folder, existsSync(path.join(ROOT, folder))]).toEqual([folder, false]);
  });

  it('has the version of the package and of the skill, so an app sees each new version', () => {
    const { version } = JSON.parse(textOf('packages', 'auto-chef', 'package.json')) as { readonly version: string };

    expect(entry?.version).toBe(version);
    expect(textOf('skills', 'ask-marcel-auto-chef', 'SKILL.md')).toContain(`version: "${version}"`);
  });

  it('comes with an install text that says what to do when no program is there', () => {
    expect(textOf('skills', 'ask-marcel-auto-chef', 'INSTALL.md')).toContain('or a marketplace copied the skill text, with no `bin/`');
  });
});
