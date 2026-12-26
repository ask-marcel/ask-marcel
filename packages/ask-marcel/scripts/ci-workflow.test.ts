import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// The limits of the job "gates" of ci.yml, read from the file itself: a new push to a pull request stops the run of the
// push before it, nothing else is ever stopped, and no run holds a runner for hours.
type Gates = { readonly concurrency?: unknown; readonly 'timeout-minutes'?: number };
type Workflow = { readonly jobs: Readonly<Record<string, Gates>> };

const ci = Bun.YAML.parse(readFileSync(path.join(import.meta.dir, '..', '..', '..', '.github', 'workflows', 'ci.yml'), 'utf8')) as Workflow;
const gates = ci.jobs['gates'];

describe('the job "gates" of the ci workflow', () => {
  it('stops the run of an older push to the same pull request, and never a run on main, of a tag or of the same head', () => {
    expect(gates?.concurrency).toEqual({
      group: "ci-gates-${{ github.event_name == 'pull_request' && github.ref || github.run_id }}",
      'cancel-in-progress': "${{ github.event_name == 'pull_request' && github.event.action == 'synchronize' }}",
    });
  });

  it('stops after 45 minutes, which is above the longest run (some 30 minutes: the mutation stops by itself after 25)', () => {
    expect(gates?.['timeout-minutes']).toBe(45);
  });
});

// A self-test proves its gate can still fail; nobody runs it by hand, so the job "gates" runs each one. Not run there:
const NOT_RUN_IN_CI: ReadonlySet<string> = new Set([
  // its self-test reads SKILL.md from the folder above scripts/, which holds the skill only in the atelier skill tree
  'check-reply.py',
]);

describe('the self-tests of the scripts', () => {
  it('runs in the job "gates" the self-test of every script that has one, so a gate that can no longer fail turns CI red', () => {
    const runs = ((gates as Gates & { readonly steps?: readonly { readonly run?: string }[] }).steps ?? []).map((step) => step.run ?? '').join('\n');
    const withSelftest = readdirSync(import.meta.dir).filter(
      (name) => /\.(sh|py|ts)$/.test(name) && !name.endsWith('.test.ts') && readFileSync(path.join(import.meta.dir, name), 'utf8').includes('--selftest')
    );
    expect(withSelftest).toContain('check-host.py');
    expect(withSelftest.filter((name) => !NOT_RUN_IN_CI.has(name) && !runs.includes(`scripts/${name} --selftest`))).toEqual([]);
  });
});
