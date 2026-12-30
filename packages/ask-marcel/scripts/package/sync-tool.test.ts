import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { bunCommand } from '../../src/domain/bun-start.ts';
import { writeBunProgram } from './bun-zip.ts';
import { compileExe } from './compile.ts';
import { oneExeEntryText } from './one-exe.ts';
import { bodyChildOf } from './sync-tool.ts';

// A small sync tool with the parts that the package needs, as in ask-marcel-office-sync.
const made = mkdtempSync(path.join(tmpdir(), 'ask-marcel sync tool-'));
const root = realpathSync.native(made);
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

const SYNC = 'ask-marcel-office-sync';
const START = [
  "const done = Bun.spawnSync([...(globalThis as unknown as { askMarcelSyncBodyChild: string[] }).askMarcelSyncBodyChild], { stdin: new Blob(['a mail']), stdout: 'pipe' });",
  'console.log(done.stdout.toString());',
].join('\n');
const CHILD = 'export const runBodyChild = async (): Promise<never> => {\n  process.stdout.write(`text of ${await Bun.stdin.text()}`);\n  process.exit(0);\n};\n';

const repositoryOf = (name: string, texts: Readonly<Record<string, string>>): string => {
  const repository = path.join(root, name);
  for (const [file, text] of Object.entries(texts)) {
    mkdirSync(path.dirname(path.join(repository, file)), { recursive: true });
    writeFileSync(path.join(repository, file), text);
  }
  return repository;
};
// A test of the sync tool can name each part too: that one does not count.
const GOOD = {
  'src/main.ts': START,
  'src/options.ts': "export const ROW = { waits: 'not-read' }; const NAMES = ['--time-limit', 'the program that converts messages does not start'];",
  'src/infra/body-child.ts': CHILD,
  'src/infra/body-child.test.ts': START,
};
const NOTHING = 'export const answerConversion = null;';
const LIMIT = 60_000;

const answerOf = (command: ReadonlyArray<string>): string =>
  Bun.spawnSync([...command, 'tool', SYNC], { cwd: root, stdout: 'pipe' })
    .stdout.toString()
    .trim();

describe('the program for the bodies of mails, inside the package', () => {
  const sync = repositoryOf('good', GOOD);
  const empty = path.join(repositoryOf('empty', { 'empty.ts': NOTHING }), 'empty.ts');
  const tools = [{ tool: SYNC, entry: path.join(sync, 'src', 'main.ts'), patches: [] }];

  it(
    'is started by the compiled program through itself',
    async () => {
      const [entry, outfile] = [path.join(root, 'entry.ts'), path.join(root, 'one program', process.platform === 'win32' ? 'ask-marcel.exe' : 'ask-marcel')];
      writeFileSync(entry, oneExeEntryText(empty, empty, tools, bodyChildOf(sync)));
      const system = { win32: 'windows', darwin: 'darwin' }[process.platform as string] ?? 'linux';
      await compileExe({ entry, outfile, target: `bun-${system}-${process.arch}` as Bun.Build.CompileTarget, patches: [] });

      expect(answerOf([outfile])).toBe('text of a mail');
    },
    LIMIT
  );

  it(
    'is a file of its own in the zip for Bun, started with the settings of Ask Marcel',
    async () => {
      const bin = path.join(root, 'zip for bun', 'bin');
      await writeBunProgram({
        bin,
        work: path.join(root, 'work'),
        main: empty,
        syncChild: empty,
        bodyChild: bodyChildOf(sync),
        token: empty,
        tools,
        repositories: [],
        needed: Bun.version,
      });

      expect(answerOf(bunCommand(process.execPath, (name) => path.join(bin, name)))).toBe('text of a mail');
    },
    LIMIT
  );
});

it.each([
  ['does not start its program with the words of the package', { 'src/main.ts': '' }],
  ['reads these words at two places', { 'src/other.ts': START }],
  ['has no program for the bodies of mails', { 'src/infra/body-child.ts': '' }],
  ['has this program in another file', { 'src/infra/body-child.ts': '', 'src/other.ts': CHILD }],
  ['does not know the time limit', { 'src/options.ts': "export const ROW = { waits: 'not-read' }; const NAMES = ['the program that converts messages does not start'];" }],
  ['has no sign for mail that it did not come to', { 'src/options.ts': "export const NAMES = ['--time-limit', 'not-read', 'the program that converts messages does not start'];" }],
  ['has other words for a program that does not start', { 'src/options.ts': "export const ROW = { waits: 'not-read' }; const NAMES = ['--time-limit'];" }],
])('a build stops when the sync tool %s', (name, changed) => {
  const repository = repositoryOf(name, { ...GOOD, ...changed });

  expect(() => bodyChildOf(repository)).toThrow('this version of Ask Marcel needs another version of it');
});
