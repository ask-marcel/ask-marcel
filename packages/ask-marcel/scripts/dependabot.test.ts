import { describe, expect, it } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Dependabot proposes, a person lands: the file asks for the updates, land.yml skips a dependabot/ branch, and the
// daily branch check leaves such a branch alone while its pull request waits for the owner.
type Update = { readonly 'package-ecosystem': string; readonly directory: string; readonly 'commit-message': { readonly prefix: string } };
type Dependabot = { readonly version: number; readonly updates: ReadonlyArray<Update> };
type Step = { readonly run?: string; readonly env?: Readonly<Record<string, string>> };
type Workflow = { readonly jobs: Readonly<Record<string, { readonly if?: string; readonly steps?: ReadonlyArray<Step> }>> };

const ROOT = path.join(import.meta.dir, '..', '..', '..');
const read = (name: string): unknown => Bun.YAML.parse(readFileSync(path.join(ROOT, '.github', name), 'utf8'));
const dependabot = (): Dependabot => read('dependabot.yml') as Dependabot;
const jobOf = (workflow: string, job: string): Workflow['jobs'][string] | undefined => (read(`workflows/${workflow}`) as Workflow).jobs[job];

describe('the Dependabot file', () => {
  it('asks for updates of the Bun packages where bun.lock is, and of the actions of the workflows', () => {
    const { version, updates } = dependabot();
    expect(version).toBe(2);
    expect(updates.map((update) => [update['package-ecosystem'], update.directory])).toEqual([
      ['bun', '/packages/ask-marcel'],
      ['github-actions', '/'],
    ]);
    expect(existsSync(path.join(ROOT, 'packages', 'ask-marcel', 'bun.lock'))).toBe(true);
  });

  it('gives each update a prefix that makes a Conventional Commits header, because Dependabot adds the colon and the subject', () => {
    expect(dependabot().updates.map((update) => update['commit-message'].prefix)).toEqual(['chore(deps)', 'ci(deps)']);
  });
});

describe('a Dependabot branch', () => {
  it('never lands by itself: the skip is one of the terms of the land job that must all be true', () => {
    const condition = jobOf('land.yml', 'land')?.if ?? '';
    expect(condition.split('&&').map((term) => term.trim())).toContain("!startsWith(github.event.workflow_run.head_branch, 'dependabot/')");
    expect(condition).not.toContain('||');
  });

  it('does not turn the daily branch check red while it waits for the owner; only a release branch is left alone too', () => {
    const check = jobOf('branches.yml', 'branches')?.steps?.find(({ run }) => run === 'bash scripts/check-branches.sh');
    expect(check?.env?.['KEEP_BRANCHES']).toBe('^(release|dependabot)/');
  });
});

describe('what keeps the Dependabot skip true', () => {
  type Settings = {
    readonly 'pull-request-branch-name'?: unknown;
    readonly 'open-pull-requests-limit'?: number;
    readonly groups?: Readonly<Record<string, { readonly 'update-types'?: ReadonlyArray<string> }>>;
  };
  const settings = (): ReadonlyArray<Update & Settings> => dependabot().updates;

  it('leaves the branch name of Dependabot as it is, because another separator gives dependabot-bun-..., which the skip does not see', () => {
    expect(settings().filter((update) => update['pull-request-branch-name'] !== undefined)).toEqual([]);
  });

  it('opens pull requests for each ecosystem: a limit of 0 turns the updates off with no message', () => {
    expect(settings().filter((update) => update['open-pull-requests-limit'] === 0)).toEqual([]);
  });

  it('groups only minor and patch updates, so that a major update comes alone', () => {
    const groups = settings().map((update) => Object.values(update.groups ?? {}).map((group) => group['update-types']));
    expect(groups).toEqual([[['minor', 'patch']], [['minor', 'patch']]]);
  });

  it('is in each job of land.yml, next to the term that keeps a fork out, so no second job can merge what the first one skips', () => {
    const { jobs } = read('workflows/land.yml') as Workflow;
    const required = ["!startsWith(github.event.workflow_run.head_branch, 'dependabot/')", 'github.event.workflow_run.head_repository.full_name == github.repository'];
    const open = Object.entries(jobs).filter(([, job]) => {
      const condition = job.if ?? '';
      const terms = new Set(condition.split('&&').map((term) => term.trim()));
      return condition.includes('||') || required.some((term) => !terms.has(term));
    });
    expect(Object.keys(jobs)).toContain('land');
    expect(open.map(([name]) => name)).toEqual([]);
  });
});
