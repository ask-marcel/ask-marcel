import { afterAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself, started as the start file of the zip for Bun does it: with the words of `globalThis.askMarcelBun`. Here the
// words lead to a small program that only writes what it got. The home is empty, and nothing asks GitHub.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const made = mkdtempSync(path.join(tmpdir(), 'ask-marcel-bun-form-'));
const root = realpathSync.native(made);
const [bin, workspace, home, got] = [path.join(root, 'bin'), path.join(root, 'work'), path.join(root, 'home'), path.join(root, 'got.json')];
for (const folder of [bin, workspace, home]) mkdirSync(folder);
const again = path.join(root, 'again.js');
writeFileSync(again, `require('node:fs').writeFileSync(${JSON.stringify(got)}, JSON.stringify(process.argv.slice(2)));`);
const command = [process.execPath, again, 'our word'];
const form = path.join(root, 'form.ts');
writeFileSync(
  form,
  `globalThis.askMarcelInsideTools = ['ask-marcel-office-sync'];
globalThis.askMarcelBun = ${JSON.stringify({ folder: bin, command, person: command })};
await import(${JSON.stringify(MAIN)});`
);
afterAll(() => rmSync(root, { recursive: true, force: true }));

const run = (...words: ReadonlyArray<string>): Readonly<Record<string, unknown>> => {
  const env = { ...process.env, HOME: home, USERPROFILE: home, LOCALAPPDATA: home, ASKMARCEL_UPDATE_CHECK: 'off' };
  const { stdout } = Bun.spawnSync([process.execPath, form, ...words], { cwd: workspace, env, stdin: 'ignore', stderr: 'ignore' });
  return JSON.parse(stdout.toString()) as Readonly<Record<string, unknown>>;
};

describe('the program in the zip for Bun', () => {
  it('names the zip for Bun as its next version, on each system', () => expect(run('update')).toMatchObject({ zip: 'ask-marcel-bun.zip' }), TEST_LIMIT);

  it(
    'starts itself again in the background with all words of its start',
    async () => {
      run('store-setup', '--workspace', workspace, '--since', '2026-12-01', '--mailbox', '--background');
      for (let waited = 0; waited < 20_000 && !existsSync(got); waited += 100) await Bun.sleep(100);

      expect(JSON.parse(readFileSync(got, 'utf8')).slice(0, 2)).toEqual(['our word', 'store-setup']);
    },
    TEST_LIMIT
  );
});
