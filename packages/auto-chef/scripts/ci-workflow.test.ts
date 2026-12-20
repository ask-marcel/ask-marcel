import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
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

  it('stops after 90 minutes, which is above the longest run so far (56 minutes, a large pull request in mutation)', () => {
    expect(gates?.['timeout-minutes']).toBe(90);
  });
});
