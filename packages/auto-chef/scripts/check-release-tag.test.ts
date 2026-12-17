import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const SCRIPT = path.join(import.meta.dir, 'check-release-tag.sh').replaceAll('\\', '/');
const TEST_LIMIT = 120_000;
const root = mkdtempSync(path.join(tmpdir(), 'auto-chef-release-tag-'));

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const git = (folder: string, ...args: ReadonlyArray<string>): void => {
  const identity = ['-c', 'user.name=tester', '-c', 'user.email=tester@users.noreply.github.com', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false'];
  const run = Bun.spawnSync(['git', ...identity, ...args], { cwd: folder, stdout: 'pipe', stderr: 'pipe' });
  if (run.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${run.stderr.toString()}`);
};

// A repository whose origin/main is its first commit, with package.json at `version` and a section of CHANGELOG.md for
// `changes`. The checkout is that commit.
const repository = (name: string, version: string, changes: string = version): string => {
  const folder = mkdtempSync(path.join(root, `${name}-`));
  git(folder, 'init', '-q', '-b', 'main');
  writeFileSync(path.join(folder, 'package.json'), `{\n  "name": "test",\n  "version": "${version}",\n  "dependencies": { "version": "9.9.9" }\n}\n`);
  writeFileSync(path.join(folder, 'CHANGELOG.md'), `# Changelog\n\n## Unreleased\n\n- ## 1.2.3 is a text here.\n\n## ${changes} - 2027-01-01\n\n- New.\n`);
  git(folder, 'add', '-A');
  git(folder, 'commit', '-q', '-m', 'feat: first');
  git(folder, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
  return folder;
};

const check = (folder: string, tag: string): { readonly exitCode: number; readonly stdout: string; readonly stderr: string } => {
  const run = Bun.spawnSync(['bash', SCRIPT, tag], { cwd: folder, stdout: 'pipe', stderr: 'pipe' });
  return { exitCode: run.exitCode, stdout: run.stdout.toString(), stderr: run.stderr.toString() };
};

describe('the tag of a release', () => {
  it(
    'a tag "auto-chef-v" + the version of package.json on a commit of main passes, a light tag and an annotated tag',
    () => {
      const light = repository('light', '1.2.3');
      git(light, 'tag', 'auto-chef-v1.2.3');
      const annotated = repository('annotated', '1.2.3');
      git(annotated, 'tag', '-a', 'auto-chef-v1.2.3', '-m', 'release');

      for (const folder of [light, annotated]) expect(check(folder, 'auto-chef-v1.2.3')).toMatchObject({ exitCode: 0, stdout: 'version=1.2.3\n' });
    },
    TEST_LIMIT
  );

  it(
    'another version, another name, a version that is not three numbers, and a missing tag are refused',
    () => {
      const other = repository('other', '1.2.3');
      git(other, 'tag', 'auto-chef-v1.2.4');
      const odd = repository('odd', '1.2.3-beta');
      git(odd, 'tag', 'auto-chef-v1.2.3-beta');

      const ran = [check(other, 'auto-chef-v1.2.4'), check(odd, 'auto-chef-v1.2.3-beta'), check(other, 'auto-chef-v1.2.3'), check(other, '')];

      expect(ran.map(({ exitCode, stdout }) => [exitCode, stdout])).toEqual([1, 1, 1, 1].map((code) => [code, '']));
      expect(ran[0]?.stderr).toContain('the tag must be auto-chef-v1.2.3');
      expect(ran[1]?.stderr).toContain('has no version of three numbers');
      expect(ran[2]?.stderr).toContain('there is no tag auto-chef-v1.2.3 here');
      expect(ran[3]?.stderr).toContain('give the tag');

      git(other, 'tag', 'v1.2.3');
      expect(check(other, 'v1.2.3')).toMatchObject({ exitCode: 1, stdout: '' });
    },
    TEST_LIMIT
  );

  it(
    'a version with no section in CHANGELOG.md is refused at the start, not after the signature',
    () => {
      const folder = repository('no-notes', '1.2.3', '1.2.30');
      git(folder, 'tag', 'auto-chef-v1.2.3');

      expect(check(folder, 'auto-chef-v1.2.3')).toMatchObject({ exitCode: 1, stdout: '' });
      expect(check(folder, 'auto-chef-v1.2.3').stderr).toContain('CHANGELOG.md has no section "## 1.2.3"');
    },
    TEST_LIMIT
  );

  it(
    'a rehearsal needs no tag and no commit on main, but a good version and its section in CHANGELOG.md',
    () => {
      const branch = repository('rehearsal', '1.2.3');
      writeFileSync(path.join(branch, 'more.txt'), 'more\n');
      git(branch, 'add', '-A');
      git(branch, 'commit', '-q', '-m', 'feat: not on main');

      expect(check(branch, '--rehearsal')).toMatchObject({ exitCode: 0, stdout: 'version=1.2.3\n' });
      expect(check(repository('rehearsal-notes', '1.2.3', '1.2.2'), '--rehearsal')).toMatchObject({ exitCode: 1, stdout: '' });
      expect(check(repository('rehearsal-odd', '1.2'), '--rehearsal')).toMatchObject({ exitCode: 1, stdout: '' });
    },
    TEST_LIMIT
  );

  it(
    'a tag on a commit that is not on main, or a checkout of another commit, is refused',
    () => {
      const branch = repository('branch', '1.2.3');
      writeFileSync(path.join(branch, 'more.txt'), 'more\n');
      git(branch, 'add', '-A');
      git(branch, 'commit', '-q', '-m', 'feat: not on main');
      git(branch, 'tag', 'auto-chef-v1.2.3');
      const moved = repository('moved', '1.2.3');
      git(moved, 'tag', 'auto-chef-v1.2.3');
      writeFileSync(path.join(moved, 'more.txt'), 'more\n');
      git(moved, 'add', '-A');
      git(moved, 'commit', '-q', '-m', 'feat: after the tag');

      expect(check(branch, 'auto-chef-v1.2.3')).toMatchObject({ exitCode: 1, stdout: '' });
      expect(check(branch, 'auto-chef-v1.2.3').stderr).toContain('is not on main');
      expect(check(moved, 'auto-chef-v1.2.3').stderr).toContain('the checkout is not the commit of auto-chef-v1.2.3');
    },
    TEST_LIMIT
  );
});
