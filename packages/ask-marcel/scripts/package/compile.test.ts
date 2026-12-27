import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { compileExe } from './compile.ts';
import { BROWSER_INSTALLER } from './patches.ts';

// A small program made as the one of the package, started in a folder that has settings files of its own. The program reads
// none of them, and neither does the installer of the browser, which the program starts with itself as the runtime.
const TEST_LIMIT = 60_000;
const made = mkdtempSync(path.join(tmpdir(), 'ask-marcel-own-settings-'));
const root = realpathSync(made);
const [start, core, parent] = [path.join(root, 'start'), path.join(root, 'app', 'node_modules', 'playwright-core'), path.join(root, 'app')];
const [program, mark] = [path.join(parent, process.platform === 'win32' ? 'program.exe' : 'program'), path.join(root, 'mark')];
const NAME = 'ASK_MARCEL_SETTINGS_TEST';

// The call of auth that the patch changes, as it stands there.
const INSTALLER = [
  'export const install = async (runner, execPath, join, core, args) =>',
  "    runner.run(execPath, [join(core, 'cli.js'), ...args], {",
  "      env: { BUN_BE_BUN: '1' },",
  '    });',
].join('\n');
const ENTRY = [
  "import path from 'node:path';",
  "import { install } from './browser-installer.ts';",
  'const run = async (command, args, { env }) => {',
  "  const child = Bun.spawn([command, ...args], { env: { ...process.env, ...env }, stdout: 'inherit', stderr: 'inherit' });",
  '  await child.exited;',
  '};',
  "if (process.argv[2] === 'install') await install({ run }, process.execPath, path.join, process.argv[3], []);",
  `else console.log(JSON.stringify({ seen: process.env['${NAME}'] ?? 'nothing' }));`,
].join('\n');
// As Playwright does, the script starts one more script, and it takes a relative folder from INIT_CWD.
const CLI = [
  "const { fork } = require('node:child_process');",
  `if (process.argv[2] === 'again') console.log(JSON.stringify({ seen: process.env['${NAME}'] ?? 'nothing', from: process.env.INIT_CWD }));`,
  "else fork(__filename, ['again']);",
].join('\n');

const settingsIn = (folder: string): void => {
  writeFileSync(path.join(folder, 'mark.js'), `require('node:fs').appendFileSync(${JSON.stringify(mark)}, 'read ');`);
  writeFileSync(path.join(folder, 'bunfig.toml'), 'preload = ["./mark.js"]\n');
  writeFileSync(path.join(folder, '.env'), `${NAME}=read\n`);
};

const environment = Object.fromEntries(Object.entries(process.env).filter(([name]) => name !== 'INIT_CWD'));
// What the code of the settings files left since the last look.
const marks = (): string => {
  const left = existsSync(mark) ? readFileSync(mark, 'utf8') : 'none';
  rmSync(mark, { force: true });
  return left;
};
const foundBy = (...args: ReadonlyArray<string>): Readonly<Record<string, unknown>> => {
  const { stdout } = Bun.spawnSync([program, ...args], { cwd: start, env: environment, stdin: 'ignore', stderr: 'inherit' });
  return { ...(JSON.parse(stdout.toString()) as Readonly<Record<string, unknown>>), code: marks() };
};

beforeAll(async () => {
  for (const folder of [start, core]) mkdirSync(folder, { recursive: true });
  for (const folder of [start, root]) settingsIn(folder);
  writeFileSync(path.join(root, 'browser-installer.ts'), INSTALLER);
  writeFileSync(path.join(root, 'entry.ts'), ENTRY);
  writeFileSync(path.join(core, 'cli.js'), CLI);
  const target = `bun-${process.platform === 'win32' ? 'windows' : process.platform}-${process.arch}` as Bun.Build.CompileTarget;
  await compileExe({ entry: path.join(root, 'entry.ts'), outfile: program, target, patches: [BROWSER_INSTALLER] });
}, TEST_LIMIT);

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('a program of the package in a folder with settings files of Bun', () => {
  it('starts no code and takes no variable from them', () => {
    expect(foundBy()).toEqual({ seen: 'nothing', code: 'none' });
  });

  it('installs the browser with none of them, and a relative browser folder still counts from the folder of the user', () => {
    expect(foundBy('install', core)).toEqual({ seen: 'nothing', from: start, code: 'none' });
  });
});
