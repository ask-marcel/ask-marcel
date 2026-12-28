import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself with a plugin that has no yes.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-off-plugin-'));
const home = path.join(root, '.marcel');
const OTHERS = Object.entries(process.env).filter(([name]) => name.toUpperCase() !== 'PATH');

afterAll(() => rmSync(root, { recursive: true, force: true }));

const run = (...args: ReadonlyArray<string>): Readonly<Record<string, unknown>> => {
  const env = { ...Object.fromEntries(OTHERS), PATH: '' };
  const { stdout } = Bun.spawnSync([process.execPath, MAIN, ...args, '--workspace', root], { env, stdin: 'ignore', stderr: 'ignore' });
  return JSON.parse(stdout.toString()) as Readonly<Record<string, unknown>>;
};

describe('the program and a plugin that is off', () => {
  it(
    'collect and plan name the plugin that waits',
    () => {
      mkdirSync(path.join(home, 'plugins'), { recursive: true });
      writeFileSync(path.join(home, 'plugins', 'boards.md'), '---\nkind: rule\nsteps: write\n---\n## Rules\n- Hand over.\n');
      const collect = path.join(home, 'collect-last.json');
      expect(run('collect', '--out', collect)).toMatchObject({ waitingPlugins: [{ name: 'boards', why: 'new' }] });
      const text = path.join(root, 'text.json');
      writeFileSync(text, '{}');
      const { file } = run('plan', '--collect', collect, '--text', text);
      expect(readFileSync(String(file), 'utf8')).toContain('- Plugin **boards** is off (new, and it waits for your yes).');
    },
    TEST_LIMIT
  );
});
