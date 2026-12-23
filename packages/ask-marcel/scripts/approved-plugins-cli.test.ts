import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself, in a workspace of its own: the wiring of src/main.ts gives each command only the approved plugins.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-approved-'));

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const start = (...args: ReadonlyArray<string>): string => {
  const { stdout } = Bun.spawnSync([process.execPath, MAIN, ...args, '--workspace', root], { env: process.env, stdin: 'ignore', stderr: 'ignore' });
  return stdout.toString();
};
const run = (...args: ReadonlyArray<string>): unknown => JSON.parse(start(...args));

describe('the program and a plugin with no yes of the owner', () => {
  it(
    'plugins lists it only in waiting, after plugins approve it is on, and a change in the run makes done name it as waiting',
    () => {
      mkdirSync(path.join(root, '.marcel', 'plugins'), { recursive: true });
      writeFileSync(path.join(root, '.marcel', 'plugins', 'delegate.md'), '---\nkind: rule\nsteps: write\n---\n## Rules\n- Hand over.\n');

      expect(run('plugins')).toMatchObject({ plugins: [], rules: [], waiting: [{ name: 'delegate', why: 'new' }] });
      expect(run('plugins', 'approve', 'delegate')).toMatchObject({ approved: [{ name: 'delegate' }], waiting: [] });
      expect(run('plugins')).toMatchObject({ plugins: [{ name: 'delegate' }], waiting: [] });

      const file = path.join(root, '.marcel', 'plugins', 'delegate.md');
      writeFileSync(file, `${readFileSync(file, 'utf8')}- Another rule.\n`);
      const [collect, receipt] = [path.join(root, 'collect.json'), path.join(root, 'receipt.json')];
      writeFileSync(collect, JSON.stringify({ ok: true, startedAt: '2026-12-22T08:00:00.000Z', sources: [], agentPlugins: [] }));
      writeFileSync(receipt, JSON.stringify({ plugins: [{ name: 'delegate', hash: 'aa', result: 'applied', proof: 'one line' }] }));
      expect(start('done', '--collect', collect, '--plugins', receipt)).toContain('it waits for the yes of the owner: delegate');
    },
    TEST_LIMIT
  );
});
