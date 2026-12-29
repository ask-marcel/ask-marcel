import { afterAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself: the fingerprint of `plugins --draft` is the one that `plugins approve --shown` takes, and the plugin that it
// puts in its place is on for the other commands, so the hash of the text is the hash of the file on the disk.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-draft-'));
const [off, on] = ['plugins-draft', 'plugins'].map((folder) => path.join(root, '.marcel', folder, 'orders.md')) as [string, string];
const TEXT = '---\r\nkind: rule\nsteps: plan\n---\n## Rules\n- Name the late orders, für „Café“ too.\n- **Proof:** a line.\n';

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const start = (...args: ReadonlyArray<string>): string => {
  const { stdout } = Bun.spawnSync([process.execPath, MAIN, 'plugins', ...args, '--workspace', root], { env: process.env, stdin: 'ignore', stderr: 'ignore' });
  return stdout.toString();
};

describe('the yes to a text that the owner saw', () => {
  it(
    'puts this text in the plugins folder and switches it on; a text that changed stays off, and the old one works',
    () => {
      type Draft = { readonly fingerprint: string; readonly text: string };
      mkdirSync(path.dirname(off), { recursive: true });
      writeFileSync(off, TEXT);
      const { fingerprint, text } = JSON.parse(start('--draft', 'orders')) as Draft;
      expect(text).toBe(TEXT);

      expect(JSON.parse(start('approve', 'orders', '--shown', fingerprint))).toEqual({
        approved: [{ name: 'orders', kind: 'rule', command: null, files: ['.marcel/plugins/orders.md'] }],
      });
      expect([readFileSync(on, 'utf8'), existsSync(off)]).toEqual([TEXT, false]);
      expect(JSON.parse(start())).toMatchObject({ plugins: [{ name: 'orders' }], waiting: [] });

      writeFileSync(off, `${TEXT}- One more rule.\n`);
      expect(start('approve', 'orders', '--shown', fingerprint)).toStartWith('failed at pluginDraft: the text of "orders" is not the one that was shown');
      expect(JSON.parse(start())).toMatchObject({ plugins: [{ name: 'orders' }], waiting: [] });
    },
    TEST_LIMIT
  );
});
