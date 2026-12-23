import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

// The skill and its package had other folders before the first release. A branch from that time brings a new file back
// into them with no conflict, and then nothing builds, tests or installs that file.
const ROOT = path.join(import.meta.dir, '..', '..', '..');

describe('the old folders of the skill and its package', () => {
  it('hold no file', () => {
    const listed = Bun.spawnSync(['git', 'ls-files', '--cached', '--others', '--exclude-standard', '--', 'packages/auto-chef', 'skills/ask-marcel-auto-chef'], { cwd: ROOT });

    expect([listed.exitCode, listed.stdout.toString()]).toEqual([0, '']);
  });
});

describe('the install text', () => {
  const install = readFileSync(path.join(ROOT, 'skills', 'ask-marcel', 'INSTALL.md'), 'utf8');

  it('tells this skill from another one with the same name by a file that only this one has', () => {
    expect(existsSync(path.join(ROOT, 'skills', 'ask-marcel', 'INSTRUCTIONS.md'))).toBe(true);
    expect(install).toContain('look for `INSTRUCTIONS.md` in it');
    expect(install).toContain('Without it, it is another skill');
  });

  it('names the old folder of this skill, so that not two of them run', () => {
    expect(install).toContain('`ask-marcel-auto-chef/` is the old name of this skill');
  });
});
