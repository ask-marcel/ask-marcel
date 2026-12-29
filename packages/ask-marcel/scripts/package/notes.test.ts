import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { changesOf, notesOf } from './notes.ts';

const CHANGELOG = '# Changelog\n\nText.\n\n## 1.10.0 - 2027-01-02\n\n- New.\n\n### Detail\n\n- More.\n\n## 1.1.0 - 2027-01-01\n\n- Old.\n';

describe('the notes of a release', () => {
  it('take the section of the version only, with its smaller headings', () => {
    expect(changesOf(CHANGELOG, '1.10.0')).toBe('- New.\n\n### Detail\n\n- More.');
    expect(changesOf(CHANGELOG, '1.1.0')).toBe('- Old.');
    expect(() => changesOf(CHANGELOG, '1.1')).toThrow('CHANGELOG.md has no section ## 1.1');
  });

  it('give each file with its SHA-256, and say which program has a signature', () => {
    const notes = notesOf('- New.', ['aa  one.zip\n', 'bb  two.zip\n']);

    expect(notes.startsWith('- New.\n\n## Files\n')).toBe(true);
    expect(notes).toContain('| `one.zip` | `aa` |\n| `two.zip` | `bb` |\n');
    expect(notes).toContain('The Windows program has one only when `VERSION.json` in its zip names a `signer`.');
  });

  it('CHANGELOG.md has a section for the version of package.json', () => {
    const folder = path.join(import.meta.dir, '..', '..');
    const { version } = JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8')) as { version: string };

    const changelog = readFileSync(path.join(folder, 'CHANGELOG.md'), 'utf8');

    expect(changesOf(changelog, version).length).toBeGreaterThan(0);
  });
});
