import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// The zip for Bun takes the same way as the other zips: one build, a recorded SHA-256, a test on each system, then the release.
type Step = { readonly name?: string; readonly run?: string; readonly env?: Readonly<Record<string, string>>; readonly with?: Readonly<Record<string, string>> };
type Job = { readonly needs?: ReadonlyArray<string>; readonly outputs?: Readonly<Record<string, string>>; readonly steps?: ReadonlyArray<Step> };
const file = path.join(import.meta.dir, '..', '..', '..', '.github', 'workflows', 'release.yml');
const { jobs } = Bun.YAML.parse(readFileSync(file, 'utf8')) as { readonly jobs: Readonly<Record<string, Job>> };
const stepsOf = (job: string): ReadonlyArray<Step> => jobs[job]?.steps ?? [];
const runsOf = (job: string): string =>
  stepsOf(job)
    .map(({ run = '' }) => run)
    .join('\n');
const SUM = '${{ needs.build.outputs.bun }}';

describe('the zip for Bun in the release', () => {
  it('is built with the others, and its SHA-256 is recorded', () => {
    expect(jobs['build']?.outputs?.['bun']).toBe('${{ steps.sums.outputs.bun }}');
    expect(runsOf('build')).toContain("bun = '*-bun.zip'");
    expect(stepsOf('build').filter((step) => step.with?.['name'] === 'zip-bun')).toHaveLength(1);
  });

  it.each(['test-windows', 'test-linux', 'test-macos'])('is compared, then tested, by %s', (job) => {
    const steps = stepsOf(job);
    const compared = steps.findIndex((step) => step.env?.['EXPECTED'] === SUM);
    const tested = steps.findIndex((step) => step.run?.includes('scripts/smoke-bun.ts dist/ask-marcel-bun.zip') === true);

    expect(jobs[job]?.needs).toContain('build');
    expect(compared).toBeGreaterThan(0);
    expect(tested).toBeGreaterThan(compared);
  });

  it('is public only as the tested file, with the three others and the four checksums', () => {
    const compared = stepsOf('publish').find((step) => step.env?.['BUN'] === SUM);

    expect(compared?.run).toContain('"$BUN" ask-marcel-bun.zip');
    expect(runsOf('publish').match(/= 8 \]/g)).toHaveLength(2);
    expect(readFileSync(path.join(import.meta.dir, 'release-notes.ts'), 'utf8')).toContain('sums.length !== 4');
  });
});
