import { afterAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// The program itself, with the real catalogue: one text goes from the list to `plugins/`, and only with the yes to that text.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-catalog-'));
const fileOf = (folder: string, name: string): string => path.join(root, '.marcel', folder, `${name}.md`);

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const start = (...args: ReadonlyArray<string>): string =>
  Bun.spawnSync([process.execPath, MAIN, 'plugins', ...args, '--workspace', root], { env: process.env, stdin: 'ignore', stderr: 'ignore' }).stdout.toString();
type Row = { readonly name: string; readonly here: string; readonly match?: string };
const weekAhead = (): Row | undefined => (JSON.parse(start('--catalog')) as { readonly catalog: ReadonlyArray<Row> }).catalog.find((row) => row.name === 'week-ahead');
type Laid = { readonly fingerprint: string; readonly isOn: boolean; readonly toFill: boolean; readonly text: string };
const lay = (name: string): Laid => JSON.parse(start('--catalog', name)) as Laid;

describe('a plugin of the catalogue', () => {
  it(
    'is on only after the yes to its text, and the rows of the owner stay',
    () => {
      mkdirSync(path.join(root, '.marcel', 'memory'), { recursive: true });
      expect(weekAhead()).toMatchObject({ here: 'no' });

      const { fingerprint, text } = lay('week-ahead');
      expect(existsSync(fileOf('plugins', 'week-ahead'))).toBe(false);
      start('approve', 'week-ahead', '--shown', fingerprint);
      expect(readFileSync(fileOf('plugins', 'week-ahead'), 'utf8')).toBe(text);
      expect(weekAhead()).toMatchObject({ here: 'on', match: 'unchanged' });
      expect(lay('week-ahead')).toMatchObject({ isOn: true });

      const open = lay('customers-first');
      expect(open.toFill).toBe(true);
      const filled = open.text.replace(/\| <customer> .*\n$/, '| Northwind | northwind.example | 1 |\n');
      writeFileSync(fileOf('plugins-draft', 'customers-first'), filled);
      expect(lay('customers-first')).toMatchObject({ text: filled, toFill: false });
      expect(readFileSync(fileOf('plugins-draft', 'customers-first'), 'utf8')).toBe(filled);
    },
    TEST_LIMIT
  );
});
