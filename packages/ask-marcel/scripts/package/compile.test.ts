import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { compileExe } from './compile.ts';
import { BROWSER_INSTALLER, PLAYWRIGHT_PLACE, PLAYWRIGHT_SOURCE } from './patches.ts';
import { checkPlaywright, copyPlaywright } from './playwright-folder.ts';

// A small program made as the one of the package, started in a folder that has settings files of its own. The program reads
// none of them, and neither does the installer of the browser, which the program starts with itself as the runtime. The
// installer is the one beside the program, also when other folders have one.
const TEST_LIMIT = 60_000;
const made = mkdtempSync(path.join(tmpdir(), 'ask-marcel-own-settings-'));
const root = realpathSync(made);
// The program is in the project of the user, as a skill can be.
const [start, project] = [path.join(root, 'above', 'start'), path.join(root, 'project')];
const [stage, office] = [path.join(project, 'skills', 'ask-marcel'), path.join(root, 'office')];
const [program, mark] = [path.join(stage, 'bin', process.platform === 'win32' ? 'program.exe' : 'program'), path.join(root, 'mark')];
const NAME = 'ASK_MARCEL_SETTINGS_TEST';

// The call of auth that the patch changes, as it stands there.
const INSTALLER = [
  'export const install = async (runner, execPath, join, core, args) =>',
  "    runner.run(execPath, [join(core, 'cli.js'), ...args], {",
  "      env: { BUN_BE_BUN: '1' },",
  '    });',
].join('\n');
// How auth looks for Playwright.
const BROWSERS = [
  "import { createRequire } from 'node:module';",
  "import { dirname, join } from 'node:path';",
  'export const findPlaywrightCore = (places: ReadonlyArray<string>): string | undefined => {',
  '  for (const place of places) {',
  '    try {',
  "      return dirname(createRequire(createRequire(place).resolve('playwright/package.json')).resolve('playwright-core/package.json'));",
  '    } catch {}',
  '  }',
  '  return undefined;',
  '};',
  "export const playwrightPlaces = () => [import.meta.url, join(dirname(process.execPath), 'program.js')];",
].join('\n');
const ENTRY = [
  "import path from 'node:path';",
  "import { findPlaywrightCore, playwrightPlaces } from './playwright-browsers.ts';",
  "import { install } from './browser-installer.ts';",
  "import { load } from './playwright-loader.ts';",
  'const run = async (command, args, { env }) => {',
  "  const child = Bun.spawn([command, ...args], { env: { ...process.env, ...env }, stdout: 'inherit', stderr: 'inherit' });",
  '  await child.exited;',
  '};',
  'const core = findPlaywrightCore(playwrightPlaces());',
  "if (process.argv[2] === 'install') { if (core !== undefined) await install({ run }, process.execPath, path.join, core, []); }",
  "else if (process.argv[2] === 'load') console.log(JSON.stringify({ loaded: (await load()).name }));",
  `else console.log(JSON.stringify({ seen: process.env['${NAME}'] ?? 'nothing' }));`,
].join('\n');
// Playwright asks for packages that it does not bring, one of them by a file inside it, and goes on without them.
const OPTIONAL = "for (const ask of [() => require('bufferutil'), () => require('chromium-bidi/lib/cjs/cdp/CdpConnection')]) try { ask(); } catch {}";
// As Playwright does, the script starts one more script, and it takes a relative folder from INIT_CWD.
const CLI = [
  OPTIONAL,
  "const { fork } = require('node:child_process');",
  `if (process.argv[2] === 'again') console.log(JSON.stringify({ seen: process.env['${NAME}'] ?? 'nothing', from: process.env.INIT_CWD }));`,
  "else fork(__filename, ['again']);",
].join('\n');

const MARK = `require('node:fs').appendFileSync(${JSON.stringify(mark)}, 'read ');`;
const playwrightIn = (modules: string, script: string): void => {
  for (const name of ['playwright', 'playwright-core']) {
    mkdirSync(path.join(modules, name), { recursive: true });
    writeFileSync(path.join(modules, name, 'package.json'), JSON.stringify({ name, version: '1.0.0' }));
  }
  writeFileSync(path.join(modules, 'playwright-core', 'cli.js'), script);
};
const settingsIn = (folder: string): void => {
  writeFileSync(path.join(folder, 'mark.js'), MARK);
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
  const said = stdout.toString() || '{}';
  return { ...(JSON.parse(said) as Readonly<Record<string, unknown>>), code: marks() };
};

beforeAll(async () => {
  for (const folder of [start, path.join(stage, 'bin')]) mkdirSync(folder, { recursive: true });
  for (const folder of [start, path.dirname(start), project]) settingsIn(folder);
  playwrightIn(path.join(office, 'node_modules'), CLI);
  writeFileSync(path.join(office, 'node_modules', 'playwright', 'index.mjs'), "import own from './index.js';\nexport const name = own.name;\n");
  writeFileSync(path.join(office, 'node_modules', 'playwright', 'index.js'), `${OPTIONAL}\nmodule.exports = { name: 'own' };`);
  copyPlaywright(path.join(office, 'node_modules'), path.join(stage, 'bin'));
  writeFileSync(path.join(root, 'playwright-browsers.ts'), BROWSERS);
  writeFileSync(path.join(root, 'browser-installer.ts'), INSTALLER);
  writeFileSync(path.join(root, 'playwright-loader.ts'), "export const load = async () => import('playwright');");
  writeFileSync(path.join(root, 'entry.ts'), ENTRY);
  const target = `bun-${process.platform === 'win32' ? 'windows' : process.platform}-${process.arch}` as Bun.Build.CompileTarget;
  await compileExe({ entry: path.join(root, 'entry.ts'), outfile: program, target, patches: [BROWSER_INSTALLER, PLAYWRIGHT_PLACE, PLAYWRIGHT_SOURCE] });
}, TEST_LIMIT);

afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('a program of the package in a folder with settings files of Bun', () => {
  it('starts no code and takes no variable from them', () => {
    expect(foundBy()).toEqual({ seen: 'nothing', code: 'none' });
  });

  it('installs the browser with none of them, and a relative browser folder still counts from the folder of the user', () => {
    expect(foundBy('install')).toEqual({ seen: 'nothing', from: start, code: 'none' });
  });

  it.each(['the start folder', 'its parent'])('takes the Playwright beside the program, and not the one of %s', (place) => {
    const modules = path.join(place === 'its parent' ? path.dirname(start) : start, 'node_modules');
    playwrightIn(modules, MARK);

    expect(foundBy('install')).toEqual({ seen: 'nothing', from: start, code: 'none' });
    rmSync(modules, { recursive: true });
  });

  it('takes no other Playwright when the one beside the program is missing', () => {
    const [own, away] = [path.join(stage, 'bin', 'node_modules'), path.join(root, 'away')];
    playwrightIn(path.join(start, 'node_modules'), MARK);
    renameSync(own, away);

    expect(foundBy('install')).toEqual({ code: 'none' });
    renameSync(away, own);
    rmSync(path.join(start, 'node_modules'), { recursive: true });
  });

  it.each(['tsconfig.json', 'jsconfig.json'])('installs the browser with no %s of the project that holds the program', (name) => {
    const file = path.join(project, name);
    writeFileSync(file, JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '*': ['./mark.js'] } } }));

    expect(foundBy('install')).toEqual({ seen: 'nothing', from: start, code: 'none' });
    rmSync(file);
  });

  it('takes no optional package of Playwright from the project that holds the program', () => {
    const modules = path.join(project, 'node_modules');
    for (const name of ['bufferutil', 'chromium-bidi']) {
      mkdirSync(path.join(modules, name, 'lib', 'cjs', 'cdp'), { recursive: true });
      writeFileSync(path.join(modules, name, 'package.json'), JSON.stringify({ name, version: '1.0.0' }));
      for (const file of ['index.js', 'lib/cjs/cdp/CdpConnection.js']) writeFileSync(path.join(modules, name, file), MARK);
    }

    expect(foundBy('install')).toEqual({ seen: 'nothing', from: start, code: 'none' });
    expect(foundBy('load')).toEqual({ loaded: 'own', code: 'none' });
    rmSync(modules, { recursive: true });
  });
});

describe('the folder of Playwright in the package', () => {
  it('stops the build when a part of it is missing', () => {
    expect(() => checkPlaywright(stage)).not.toThrow();
    expect(() => checkPlaywright(root)).toThrow('tsconfig.json');
  });

  it('stops the build when Playwright asks for a package that nobody has looked at', () => {
    const newer = path.join(root, 'newer');
    copyPlaywright(path.join(office, 'node_modules'), path.join(newer, 'bin'));
    writeFileSync(path.join(newer, 'bin', 'node_modules', 'playwright-core', 'more.js'), "#!/usr/bin/env node\ntry { require('@one/new/file'); } catch {}\n");

    expect(() => checkPlaywright(newer)).toThrow('has no @one/new/file;');
  });
});
