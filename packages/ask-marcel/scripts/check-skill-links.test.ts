import { afterAll, describe, expect, it } from 'bun:test';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const ROOT = path.join(import.meta.dir, '..', '..', '..');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-skill-links-'));

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

// What a hook or an alias hands to git (GIT_DIR, GIT_INDEX_FILE, ...): the git calls of the tests must work on their
// own repositories, never on the repository those name.
const LOCAL_VARIABLES = new Set(Bun.spawnSync(['git', 'rev-parse', '--local-env-vars'], { cwd: root }).stdout.toString().split('\n'));
const environment = Object.fromEntries(Object.entries(Bun.env).filter(([name]) => !LOCAL_VARIABLES.has(name)));

const git = (folder: string, ...args: ReadonlyArray<string>): { readonly exitCode: number | null; readonly output: string } => {
  const identity = ['-c', 'user.name=tester', '-c', 'user.email=tester@users.noreply.github.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=.githooks'];
  const run = Bun.spawnSync(['git', ...identity, ...args], { cwd: folder, env: environment, stdout: 'pipe', stderr: 'pipe' });
  return { exitCode: run.exitCode, output: run.stdout.toString() + run.stderr.toString() };
};

// A clone with the real root hook, the scripts it calls, and one file to commit.
const clone = (name: string): string => {
  const folder = mkdtempSync(path.join(root, `${name}-`));
  git(folder, 'init', '-q', '-b', 'main');
  mkdirSync(path.join(folder, '.githooks'));
  cpSync(path.join(ROOT, '.githooks', 'pre-commit'), path.join(folder, '.githooks', 'pre-commit'));
  const scripts = path.join('packages', 'ask-marcel', 'scripts');
  for (const script of ['check-identity.sh', 'check-skill-links.sh']) cpSync(path.join(ROOT, scripts, script), path.join(folder, scripts, script));
  mkdirSync(path.join(folder, '.claude', 'skills'), { recursive: true });
  writeFileSync(path.join(folder, 'notes.txt'), 'one\n');
  git(folder, 'add', 'notes.txt');
  return folder;
};

describe('a commit in a clone whose skills are links', () => {
  it(
    'goes on, with a warning that names each entry of .claude/skills that git wrote as a text file, and says how to repair the clone',
    () => {
      const folder = clone('text');
      writeFileSync(path.join(folder, '.claude', 'skills', 'first-skill'), '../../.agents/skills/first-skill');
      writeFileSync(path.join(folder, '.claude', 'skills', 'second-skill'), '../../.agents/skills/second-skill');

      const { exitCode, output } = git(folder, 'commit', '-m', 'docs: notes');

      expect({ exitCode, committed: git(folder, 'log', '--format=%s').output }).toEqual({ exitCode: 0, committed: 'docs: notes\n' });
      expect(output).toContain('warning: .claude/skills/first-skill is a text file');
      expect(output).toContain('warning: .claude/skills/second-skill is a text file');
      expect(output).toContain('git config core.symlinks true');
    },
    TEST_LIMIT
  );

  it(
    'gives no warning for a link, for a folder, or when there is no .claude/skills',
    () => {
      const good = clone('good');
      mkdirSync(path.join(good, '.agents', 'skills', 'linked'), { recursive: true });
      mkdirSync(path.join(good, '.claude', 'skills', 'copied'));
      // A junction needs no right on Windows; Linux and Mac ignore the type.
      symlinkSync(path.join(good, '.agents', 'skills', 'linked'), path.join(good, '.claude', 'skills', 'linked'), 'junction');
      const none = clone('none');
      rmSync(path.join(none, '.claude'), { recursive: true });

      for (const folder of [good, none]) {
        const { exitCode, output } = git(folder, 'commit', '-m', 'docs: notes');
        expect({ exitCode, warned: output.includes('warning') }).toEqual({ exitCode: 0, warned: false });
      }
    },
    TEST_LIMIT
  );

  it(
    'goes on when the check of the links itself fails',
    () => {
      const folder = clone('broken');
      writeFileSync(path.join(folder, 'packages', 'ask-marcel', 'scripts', 'check-skill-links.sh'), 'echo "the check broke" >&2\nexit 1\n');

      const { exitCode, output } = git(folder, 'commit', '-m', 'docs: notes');

      expect({ exitCode, ran: output.includes('the check broke') }).toEqual({ exitCode: 0, ran: true });
    },
    TEST_LIMIT
  );
});
