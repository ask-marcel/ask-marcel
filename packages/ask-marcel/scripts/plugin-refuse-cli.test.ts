import { afterAll, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself: after a no, `collect` does not start the plugin, no list asks for a yes, and the no ends with the text.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-refuse-'));
const [plugin, script, started] = [path.join('.marcel', 'plugins', 'orders.md'), 'orders.ts', 'started.txt'].map((name) => path.join(root, name)) as [string, string, string];
const HERE = ['--workspace', root];
const ENV = { ...process.env, HOME: root, ASKMARCEL_TOKEN_COMMAND: '/bin/false' };

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const start = (...args: ReadonlyArray<string>): Readonly<Record<string, unknown>> => {
  const { stdout } = Bun.spawnSync([process.execPath, MAIN, ...args, ...HERE], { cwd: root, env: ENV, stdin: 'ignore', stderr: 'ignore' });
  return JSON.parse(stdout.toString()) as Readonly<Record<string, unknown>>;
};
const printOf = (): string => String(start('plugins', '--draft', 'orders')['fingerprint']);

it('a plugin with a no never starts and is in no question; a change of its file asks again', () => {
  mkdirSync(path.dirname(plugin), { recursive: true });
  writeFileSync(script, `await Bun.write(${JSON.stringify(started)}, 'yes');`);
  writeFileSync(plugin, `---\nkind: script\nrun: "${process.execPath}" orders.ts\nside_by_side: web\n---\n## Read\n- A line.\n`);
  start('plugins', 'approve', 'orders');

  expect(start('plugins', '--refuse', 'orders', '--shown', printOf())).toEqual({ refused: [{ name: 'orders', kind: 'script' }] });
  expect(start('plugins')).toMatchObject({ plugins: [], waiting: [], refused: [{ name: 'orders' }] });
  expect(start('collect')).not.toHaveProperty('waitingPlugins');
  expect(existsSync(started)).toBe(false);
  expect(start('check')).not.toHaveProperty('waitingPlugins');

  writeFileSync(plugin, `${readFileSync(plugin, 'utf8')}- One more.\n`);
  expect(start('plugins')).toMatchObject({ plugins: [], waiting: [{ name: 'orders', why: 'new' }] });

  start('plugins', 'approve', 'orders', '--shown', printOf());
  start('collect');
  expect(existsSync(started)).toBe(true);
}, 60_000);
