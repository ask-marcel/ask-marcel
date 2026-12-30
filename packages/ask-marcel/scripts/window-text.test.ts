import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const textOf = (file: string): string => readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', file), 'utf8');

it('with the owner, the run says that a window of the sign-in can open, before the collect that opens it', () => {
  const [run, page] = [textOf('INSTRUCTIONS.md'), textOf('references/start-check.md')];
  const look = run.indexOf('When `endsInSeconds` of its `session` is under 9000 or missing: `references/start-check.md`, last section.');

  expect(look).toBeGreaterThan(run.indexOf('### 1. Start check'));
  expect(look).toBeLessThan(run.indexOf('### 2. Collect'));
  const last = page.slice(page.lastIndexOf('\n## '));
  expect(last).toContain('`endsInSeconds` under 9000');
  expect(last).toContain('"A browser window can open now to renew your Microsoft sign-in.');
  expect(last).toContain('run `login --renew` of that tool as a background command, and start `collect` after its end.');
  expect(last).toContain('never in phase 1');
  expect(run).toContain('is `needs-owner`: with the owner, run `login --renew`, then `collect` again.');
});
