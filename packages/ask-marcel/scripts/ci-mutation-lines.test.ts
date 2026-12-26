import { describe, expect, it } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { SCRATCH_REPO_MS, inScratchRepo } from './scratch-repo.ts';

// The owner wants no very long test on GitHub (2026-12-26): the mutation check covers the changed lines and
// stops by itself after some 25 minutes, and no workflow starts the full sweep.

type Step = { readonly run?: string; readonly env?: Readonly<Record<string, unknown>> };
type Workflow = {
  readonly on: Readonly<Record<string, unknown>>;
  readonly jobs: Readonly<Record<string, { readonly 'timeout-minutes'?: number; readonly steps?: ReadonlyArray<Step> }>>;
};

const FOLDER = path.join(import.meta.dir, '..', '..', '..', '.github', 'workflows');
const textOf = (name: string): string => readFileSync(path.join(FOLDER, name), 'utf8');
const workflow = (name: string): Workflow => Bun.YAML.parse(textOf(name)) as Workflow;

const gates = workflow('ci.yml').jobs['gates'];
const step = gates?.steps?.find(({ run }) => run?.includes('mutate-lines.ts'));

describe('the time that the mutation check may take', () => {
  it('ends by itself, well before the limit of its job, because a job that GitHub stops is red', () => {
    expect(Number(step?.env?.['MUTATION_MINUTES'])).toBeGreaterThan(0);
    expect(Number(step?.env?.['MUTATION_MINUTES'])).toBeLessThanOrEqual(25);
    expect(Number(gates?.['timeout-minutes'])).toBeGreaterThanOrEqual(40);
  });

  it('is not taken by a full run over the core: ci.yml has none, and the workflow of the full sweep has no schedule', () => {
    const full = readdirSync(FOLDER).filter((name) => /bun run mutate\s/.test(textOf(name)));

    expect(full).toEqual(['mutation.yml']);
    expect(Object.keys(workflow('mutation.yml').on)).toEqual(['workflow_dispatch']);
    expect(Number(workflow('mutation.yml').jobs['sweep']?.['timeout-minutes'])).toBeLessThanOrEqual(120);
  });
});

// Runs the step as GitHub does. The first script prints a line and ends as it is told, and the stand-in for bun says what it read.
const ran = (list: number, check: number): readonly [number, string] => {
  const seen: Array<readonly [number, string]> = [];
  inScratchRepo((repo) => {
    repo.write('scripts/mutate-changed.sh', `echo "$1 src/domain/a.ts:1-2"\nexit ${list}\n`);
    repo.write('bin/bun', `#!/usr/bin/env bash\necho "bun $*"\ncat\nexit ${check}\n`);
    repo.run(['chmod', '+x', 'bin/bun']);
    repo.write('step.sh', step?.run ?? 'exit 9');
    const { code, out } = repo.run(['bash', '-e', 'step.sh'], { PATH: `${path.join(repo.dir, 'bin')}:${process.env['PATH'] ?? ''}` });
    seen.push([code, out]);
  });
  return seen[0] ?? [-1, ''];
};

describe('the step that tests the changed lines', () => {
  it(
    'hands the changed lines on, and is red when they cannot be known as well as when the check is red',
    () => {
      const out = 'bun run scripts/mutate-lines.ts\n--lines src/domain/a.ts:1-2\n';

      expect(ran(0, 0)).toEqual([0, out]);
      expect(ran(0, 1)).toEqual([1, out]);
      expect(ran(1, 0)).toEqual([1, out]);
    },
    SCRATCH_REPO_MS
  );
});
