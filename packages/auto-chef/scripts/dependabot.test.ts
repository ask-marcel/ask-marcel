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
      ['bun', '/packages/auto-chef'],
      ['github-actions', '/'],
    ]);
    expect(existsSync(path.join(ROOT, 'packages', 'auto-chef', 'bun.lock'))).toBe(true);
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
