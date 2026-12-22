import { afterAll, describe, expect, it } from 'bun:test';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The daily branch check leaves one branch alone while its pull request is open, and still reports each other old
// branch. A remote with old branches and a `gh` that prints a fixed answer stand in for GitHub.
const SCRIPT = path.join(import.meta.dir, 'check-branches.sh');
const WORKFLOW = path.join(import.meta.dir, '..', '..', '..', '.github', 'workflows', 'branches.yml');
const KEPT = 'auto-chef-reading';
const DAY_AND_MORE_MS = 30 * 3_600_000;
const TEST_LIMIT = 60_000;

const base = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));

const git = (cwd: string, env: Readonly<Record<string, string>>, ...args: ReadonlyArray<string>): void => {
  const ran = Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@e.st', '-c', 'commit.gpgsign=false', ...args], { cwd, env: { ...base, ...env }, stderr: 'pipe' });
  if (ran.exitCode !== 0) throw new Error(ran.stderr.toString());
};

describe('the daily branch check', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'check-branches-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  // Each test has a remote of its own, with these branches, each older than a day: no test sees a branch of another one.
  const remoteWith = (...names: ReadonlyArray<string>): string => {
    const folder = mkdtempSync(path.join(root, 'remote-'));
    const work = path.join(folder, 'work');
    git(folder, {}, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
    git(folder, {}, 'clone', '-q', 'origin.git', 'work');
    git(work, {}, 'checkout', '-q', '-b', 'main');
    git(work, {}, 'commit', '-q', '--allow-empty', '-m', 'base');
    git(work, {}, 'push', '-q', 'origin', 'main');
    for (const name of names) {
      git(work, {}, 'checkout', '-q', '-b', name, 'main');
      writeFileSync(path.join(work, `${name}.txt`), name);
      git(work, {}, 'add', '-A');
      git(work, { GIT_AUTHOR_DATE: new Date(Date.now() - DAY_AND_MORE_MS).toISOString() }, 'commit', '-q', '-m', name);
      git(work, {}, 'push', '-q', 'origin', name);
    }
    return work;
  };

  // `answer`: what gh prints for the pull request, or null for a gh that fails.
  const check = (work: string, answer: string | null): { readonly exitCode: number | null; readonly output: string } => {
    const bin = mkdtempSync(path.join(root, 'bin-'));
    writeFileSync(path.join(bin, 'gh'), answer === null ? '#!/bin/sh\nexit 1\n' : `#!/bin/sh\n[ "$3" = 7 ] && echo '${answer}'\n`);
    chmodSync(path.join(bin, 'gh'), 0o755);
    const env = { ...base, PATH: `${bin}:${process.env['PATH'] ?? ''}`, DEFAULT_BRANCH: 'main', KEEP_WHILE_OPEN: `${KEPT} 7` };
    const ran = Bun.spawnSync(['bash', SCRIPT], { cwd: work, env, stdout: 'pipe', stderr: 'pipe' });
    return { exitCode: ran.exitCode, output: `${ran.stdout.toString()}${ran.stderr.toString()}` };
  };

  it(
    'leaves the one branch alone while its pull request is open, and reports it after the end of the pull request',
    () => {
      const work = remoteWith(KEPT);

      expect(check(work, `OPEN ${KEPT}`).exitCode).toBe(0);
      for (const answer of [`MERGED ${KEPT}`, `CLOSED ${KEPT}`, 'OPEN another-branch', null]) {
        const { exitCode, output } = check(work, answer);
        expect([answer, exitCode, output.includes(`STALE  ${KEPT} `)]).toEqual([answer, 1, true]);
      }
    },
    TEST_LIMIT
  );

  it(
    'still reports each other old branch, also one whose name starts or ends with the name of the kept one',
    () => {
      const others = ['other', `${KEPT}-2`, `my-${KEPT}`];

      const { exitCode, output } = check(remoteWith(KEPT, ...others), `OPEN ${KEPT}`);

      expect(exitCode).toBe(1);
      const reported = Array.from(output.matchAll(/STALE {2}(\S+)/g), ([, name = '']) => name);
      expect(new Set(reported)).toEqual(new Set(others));
    },
    TEST_LIMIT
  );

  it('names one branch and one pull request in the workflow, which can read the state of a pull request', () => {
    type Step = { readonly run?: string; readonly env?: Readonly<Record<string, string>> };
    type Workflow = { readonly permissions: unknown; readonly jobs: { readonly branches: { readonly steps: ReadonlyArray<Step> } } };
    const workflow = Bun.YAML.parse(readFileSync(WORKFLOW, 'utf8')) as Workflow;
    const step = workflow.jobs.branches.steps.find(({ run }) => run === 'bash scripts/check-branches.sh');

    expect(step?.env).toMatchObject({ KEEP_WHILE_OPEN: `${KEPT} 7`, GH_TOKEN: '${{ github.token }}', GH_REPO: '${{ github.repository }}' });
    expect(workflow.permissions).toEqual({ contents: 'read', 'pull-requests': 'read' });
  });
});
