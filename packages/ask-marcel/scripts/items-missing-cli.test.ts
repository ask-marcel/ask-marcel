import { afterAll, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself, in a folder whose item file is gone. Only the last plan tells of the open work, so each command must know where the plan is.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-items-missing-'));
const home = path.join(root, '.marcel');
const [items, input, collect, text] = ['items.json', 'ops.json', 'collect-last.json', 'text.json'].map((name) => path.join(home, name)) as [string, string, string, string];
const OTHERS = Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH');

afterAll(() => rmSync(root, { recursive: true, force: true }));

const run = (...args: ReadonlyArray<string>): { readonly code: number; readonly out: string } => {
  const env = { ...Object.fromEntries(OTHERS), PATH: '', HOME: root, USERPROFILE: root };
  const { stdout, stderr, exitCode } = Bun.spawnSync([process.execPath, MAIN, ...args, '--workspace', root], { env, stdin: 'ignore' });
  return { code: exitCode, out: `${stdout.toString()}${stderr.toString()}` };
};

it(
  'check, items, items --input and plan stop, and none of them begins a new list',
  () => {
    const startedAt = new Date().toISOString();
    mkdirSync(home, { recursive: true });
    writeFileSync(input, JSON.stringify({ operations: [{ op: 'add', kind: 'action', title: 'Send the offer' }] }));
    writeFileSync(collect, JSON.stringify({ ok: true, startedAt, endedAt: startedAt, sources: [], agentPlugins: [] }));
    writeFileSync(text, '{}');
    const plan = path.join(root, 'ask-marcel-plan-2026-12-07.md');
    writeFileSync(plan, '# Plan\n\n## Waiting on others\n\n| Id | Who |\n|---|---|\n| #9 | Kim |\n\n## Your notes\n\n');

    expect(run('check').out).toContain('but this folder had open work');
    for (const args of [['items'], ['items', '--input', input], ['plan', '--collect', collect, '--text', text]]) {
      const { code, out } = run(...args);
      expect([args[0], code]).toEqual([args[0], 1]);
      expect(out).toContain('but this folder had open work');
    }
    expect(existsSync(items)).toBe(false);

    // A folder in its place: each command says it in the words of `check`.
    mkdirSync(items);
    for (const args of [['check'], ['items'], ['items', '--input', input], ['plan', '--collect', collect, '--text', text]])
      expect(run(...args).out).toContain('items.json is a folder, and the open work must be a file: move this folder to another place');
    rmSync(items, { recursive: true });

    // The same folder with no such plan is a new one.
    rmSync(plan);
    expect(run('items', '--input', input).code).toBe(0);
    expect(existsSync(items)).toBe(true);
  },
  TEST_LIMIT
);
