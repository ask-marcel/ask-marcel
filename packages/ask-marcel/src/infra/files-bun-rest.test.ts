import { afterAll, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createBunFiles } from './files-bun.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-rest-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

it('a write that cannot take its place leaves no temporary file', async () => {
  const target = path.join(root, 'ask-marcel-plan-2027-01-11.md');
  mkdirSync(target);

  expect(await createBunFiles().writeText(target, '# Plan\n')).toMatchObject({ ok: false, error: { kind: 'write-failed', path: target } });
  expect(readdirSync(root)).toEqual(['ask-marcel-plan-2027-01-11.md']);
}, 60_000);
