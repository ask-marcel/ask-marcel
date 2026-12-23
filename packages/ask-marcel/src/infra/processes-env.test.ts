import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createBunProcesses } from './processes-bun.ts';

const TEST_LIMIT = 60_000;
const HERE = { cwd: process.cwd(), timeoutMs: 45_000, wholeStdout: true };
// Capital and small letters: Windows takes both for one name, and a program sees the letters as they were written.
const NAME = 'Ask_Marcel_Env_Test';
const PRINT = 'console.log(JSON.stringify(Object.entries(process.env)))';

type Entries = ReadonlyArray<readonly [string, string]>;
const sorted = (entries: Entries): Entries => entries.toSorted(([a], [b]) => (a < b ? -1 : 1));
const mine = (): Entries => sorted(Object.entries(process.env).map(([name, value = '']) => [name, value]));

beforeEach(() => {
  process.env[NAME] = 'set after the start';
});

afterEach(() => {
  delete process.env[NAME];
});

describe('the environment of a program that ask-marcel starts', () => {
  it(
    'is the one of ask-marcel itself, with each name in the same letters and each value as it is',
    async () => {
      const printed = await createBunProcesses().run([process.execPath, '-e', PRINT], HERE);

      expect(sorted(JSON.parse(printed.ok ? printed.value.output : '[]') as Entries)).toEqual(mine());
    },
    TEST_LIMIT
  );

  it(
    'has the names and the letters that a program gets when nobody names an environment',
    async () => {
      const { stdout } = Bun.spawnSync([process.execPath, '-e', PRINT], { stdin: 'ignore', stderr: 'ignore' });
      const given = (JSON.parse(stdout.toString()) as Entries).map(([name]) => name).filter((name) => !name.startsWith('ASKMARCEL_TOKEN_'));
      const printed = await createBunProcesses().run([process.execPath, '-e', PRINT], HERE);
      const names = new Set((JSON.parse(printed.ok ? printed.value.output : '[]') as Entries).map(([name]) => name));

      expect(given.filter((name) => !names.has(name))).toEqual([]);
    },
    TEST_LIMIT
  );

  it(
    'finds a program by its bare name on the PATH',
    async () => {
      const printed = await createBunProcesses().run(['bun', '--version'], HERE);

      expect(printed.ok && printed.value.exitCode).toBe(0);
    },
    TEST_LIMIT
  );

  it(
    'goes to a program in the background too',
    async () => {
      const folder = mkdtempSync(path.join(tmpdir(), 'ask-marcel-env-'));
      const file = path.join(folder, 'value.txt');
      const write = `const file = ${JSON.stringify(file)}; require('node:fs').writeFileSync(file + '~', process.env.${NAME} ?? 'not there'); require('node:fs').renameSync(file + '~', file)`;

      expect(createBunProcesses().start([process.execPath, '-e', write], { cwd: process.cwd() }).ok).toBe(true);
      while (!existsSync(file)) await Bun.sleep(50);
      const value = readFileSync(file, 'utf8');
      rmSync(folder, { recursive: true, force: true });

      expect(value).toBe('set after the start');
    },
    TEST_LIMIT
  );
});
