import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-commit-size-'));

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

// What a hook or an alias hands to git (GIT_DIR, GIT_INDEX_FILE, ...) and to the range check (GITHUB_*): the tests
// must work on their own repositories, never on the repository or the range those name.
const LOCAL_VARIABLES = new Set(Bun.spawnSync(['git', 'rev-parse', '--local-env-vars'], { cwd: root }).stdout.toString().split('\n'));
const environment = Object.fromEntries(Object.entries(Bun.env).filter(([name]) => !LOCAL_VARIABLES.has(name) && !name.startsWith('GITHUB_') && !name.startsWith('MAX_')));

const run = (folder: string, ...command: ReadonlyArray<string>): { readonly exitCode: number | null; readonly output: string } => {
  const done = Bun.spawnSync([...command], { cwd: folder, env: environment, stdout: 'pipe', stderr: 'pipe' });
  return { exitCode: done.exitCode, output: done.stdout.toString() + done.stderr.toString() };
};
const git = (folder: string, ...args: ReadonlyArray<string>): void => {
  const identity = ['-c', 'user.name=tester', '-c', 'user.email=tester@users.noreply.github.com', '-c', 'commit.gpgsign=false'];
  const { exitCode, output } = run(folder, 'git', ...identity, ...args);
  if (exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${output}`);
};
const script = (name: string): string => path.join(import.meta.dir, name).replaceAll('\\', '/');

const verdict = ({ exitCode, output }: { readonly exitCode: number | null; readonly output: string }): string => {
  if (exitCode === 0) return 'accepted';
  return output.includes('COMMIT TOO BIG') ? 'too big' : `exit ${exitCode}: ${output}`;
};

// What the hook says of a commit that adds 400 lines to each file, then what CI says of the same commit.
const verdicts = (...files: ReadonlyArray<string>): { readonly hook: string; readonly ci: string } => {
  const folder = mkdtempSync(path.join(root, 'repository-'));
  git(folder, 'init', '-q', '-b', 'main');
  git(folder, 'commit', '-q', '--allow-empty', '-m', 'chore: base');
  for (const file of files) {
    mkdirSync(path.join(folder, path.dirname(file)), { recursive: true });
    writeFileSync(path.join(folder, file), 'one line\n'.repeat(400));
  }
  git(folder, 'add', '-A');
  const hook = verdict(run(folder, 'bash', script('check-commit-size.sh')));
  git(folder, 'commit', '-q', '-m', 'feat: change');
  return { hook, ci: verdict(run(folder, 'bash', script('check-commit-range.sh'), 'HEAD~1', 'HEAD')) };
};

describe('the size limit of a commit, in the hook and in CI', () => {
  it(
    'does not count a large change of the lock file of ask-marcel, nor of the vendored skills',
    () => {
      expect(verdicts('packages/ask-marcel/bun.lock')).toEqual({ hook: 'accepted', ci: 'accepted' });
      expect(verdicts('.agents/skills/atelier/SKILL.md')).toEqual({ hook: 'accepted', ci: 'accepted' });
    },
    TEST_LIMIT
  );

  it(
    'refuses 400 lines of code, alone or next to a change of the lock file',
    () => {
      expect(verdicts('packages/ask-marcel/src/main.ts')).toEqual({ hook: 'too big', ci: 'too big' });
      expect(verdicts('packages/ask-marcel/bun.lock', 'packages/ask-marcel/src/main.ts')).toEqual({ hook: 'too big', ci: 'too big' });
    },
    TEST_LIMIT
  );

  it(
    'counts a bun.lock in any other folder, and a file whose name only starts like the lock file',
    () => {
      for (const file of ['bun.lock', 'packages/other/bun.lock', 'packages/ask-marcel/src/bun.lock', 'packages/ask-marcel/bun.lock.ts'])
        expect({ file, ...verdicts(file) }).toEqual({ file, hook: 'too big', ci: 'too big' });
    },
    TEST_LIMIT
  );
});
