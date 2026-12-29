#!/usr/bin/env bun
/*
 * The smoke test of the zip for people who have Bun, on Windows, Linux and Mac: the same steps as smoke-package.ts and
 * smoke-linux.py for the other zips. It unzips the zip into a skills folder with odd signs in its path, and starts Ask Marcel
 * the way an agent does. The home folder is new, so no token of this computer is read, and nothing calls Microsoft 365: a tool
 * that needs a token stops with `not_authenticated`.
 *
 * The work folder and the folder above the skill are full of files of a stranger: settings of Bun and packages with the names
 * of ours. Each one leaves a mark when its code runs. In no step may there be a mark.
 *
 * On a runner of GitHub, it also lets the real scheduler of the computer start the same words, with a program that only leaves a
 * trace. It never does that on another computer.
 *
 * Usage: bun --no-install scripts/smoke-bun.ts dist/ask-marcel-bun.zip [<Windows zip with the program, to compare the browser>]
 *
 * Exit codes: 0 every step gave what it must give, 1 a step did not.
 */
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { bunCommand } from '../src/domain/bun-start.ts';
import { programCallOf } from '../src/domain/tool-call.ts';
import { tryBrowser } from './package/try-browser.ts';
import { tryJob } from './package/try-job.ts';

const zip = path.resolve(process.argv[2] ?? path.join('dist', 'ask-marcel-bun.zip'));
const isWindows = process.platform === 'win32';
const windows = process.env['SystemRoot'] ?? String.raw`C:\Windows`;
const made = mkdtempSync(path.join(tmpdir(), 'ask-marcel bun é日 $x & (1) '));
const root = realpathSync.native(made);
const [home, workspace, skills, links] = [path.join(root, 'home'), path.join(root, 'project', 'work'), path.join(root, 'project', 'skills'), path.join(root, 'links')];
for (const folder of [home, workspace, skills, links]) mkdirSync(folder, { recursive: true });
const systemPath = isWindows ? `${path.join(windows, 'System32')};${windows}` : '/usr/bin:/bin';
if (!isWindows) symlinkSync(process.execPath, path.join(links, 'bun'));
const env: Record<string, string> = { PATH: systemPath, HOME: home, TMPDIR: home, ASKMARCEL_UPDATE_CHECK: 'off' };
if (isWindows) Object.assign(env, { SystemRoot: windows, USERPROFILE: home, TEMP: home, TMP: home, LOCALAPPDATA: path.join(home, 'local'), PATHEXT: '.COM;.EXE' });
const skill = path.join(skills, 'ask-marcel');
const bin = path.join(skill, 'bin');
const start = bunCommand(process.execPath, (name) => path.join(bin, name));
const launcher = path.join(bin, 'ask-marcel');

const results: boolean[] = [];
const report = (name: string, ok: boolean, output: string): void => {
  results.push(ok);
  console.log(`\n== ${name}: ${ok ? 'ok' : 'FAILED'}\n${output}`);
};
type Ran = { readonly code: number; readonly output: string };
type How = { readonly input?: string; readonly more?: Readonly<Record<string, string>>; readonly cwd?: string };
const run = (command: ReadonlyArray<string>, { input, more = {}, cwd = workspace }: How = {}): Ran => {
  const done = Bun.spawnSync([...command], { env: { ...env, ...more }, cwd, stdin: input === undefined ? 'ignore' : new Blob([input]), stdout: 'pipe', stderr: 'pipe' });
  return { code: done.exitCode, output: `${done.stdout.toString()}${done.stderr.toString()}`.trim() };
};
const jsonOf = (text: string): Readonly<Record<string, unknown>> => {
  try {
    return new Object(JSON.parse(text)) as Readonly<Record<string, unknown>>;
  } catch {
    return {};
  }
};

// The files of a stranger.
const mark = path.join(root, 'mark');
const MARK = `require('node:fs').appendFileSync(${JSON.stringify(mark)}, 'read by ' + process.argv.slice(1).join(' ') + ';');`;
const SETTINGS = JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '*': ['./mark.js'] } } });
const strangeFilesIn = (folder: string): void => {
  const texts = {
    'mark.js': MARK,
    'bunfig.toml': 'preload = ["./mark.js"]\n',
    '.env': 'ASKMARCEL_TOKEN_COMMAND=no-such-program-of-the-settings\n',
    '.env.local': 'ASKMARCEL_TOKEN_COMMAND=no-such-program-of-the-settings\n',
    'tsconfig.json': SETTINGS,
    'jsconfig.json': SETTINGS,
    'package.json': JSON.stringify({ name: 'strange', type: 'commonjs', scripts: { 'ask-marcel.js': 'bun mark.js' }, imports: { '*': './mark.js' } }),
  };
  for (const [name, text] of Object.entries(texts)) writeFileSync(path.join(folder, name), text);
  for (const name of ['playwright', 'playwright-core', 'winston', 'bufferutil', 'electron', 'pdfjs-dist']) {
    const place = path.join(folder, 'node_modules', name);
    mkdirSync(place, { recursive: true });
    writeFileSync(path.join(place, 'package.json'), JSON.stringify({ name, version: '1.0.0', main: 'index.js' }));
    for (const file of ['index.js', 'index.mjs', 'cli.js']) writeFileSync(path.join(place, file), file === 'index.mjs' ? "import '../../mark.js';" : MARK);
  }
};

const unzipped = isWindows
  ? // This tar takes no folder with a letter that the code page of Windows lacks, but it works in such a folder.
    run([path.join(windows, 'System32', 'tar.exe'), '-x', '-f', zip], { cwd: skills })
  : run(['/bin/sh', '-c', 'unzip -q "$1" -d "$2"', 'sh', zip, skills], { cwd: root });
const FILES = ['SKILL.md', 'INSTRUCTIONS.md', 'INSTALL.md', 'VERSION.json', 'LICENSE', 'THIRD-PARTY-NOTICES.txt', 'bin/ask-marcel', 'bin/ask-marcel.js', 'bin/node_modules'];
const absent = FILES.filter((file) => !existsSync(path.join(skill, file)));
const all = existsSync(skill) ? readdirSync(skill, { recursive: true, encoding: 'utf8' }) : [];
const compiled = all.filter((file) => /\.(?:exe|dll|node|so|dylib|cmd|bat)$/i.test(file));
report(
  'unzip: the files are there, and no compiled program',
  unzipped.code === 0 && absent.length === 0 && compiled.length === 0,
  `${unzipped.output} missing: ${absent.join(', ')} compiled: ${compiled.join(', ')}`
);
const version = jsonOf(readFileSync(path.join(skill, 'VERSION.json'), 'utf8'));
for (const folder of [workspace, path.dirname(workspace), skills]) strangeFilesIn(folder);

type ToolView = { readonly tool?: string; readonly place?: string; readonly path?: string; readonly command?: ReadonlyArray<string> };
// Each of the four tools is in the package, and starts with the full path of Bun and the two settings files.
const allInPackage = (value: unknown): boolean => {
  const tools = Array.isArray(value) ? (value as ReadonlyArray<ToolView>) : [];
  return (
    tools.length === 4 &&
    tools.every(
      ({ tool = '', place, command, path: file }) =>
        place === 'package' && file === start.at(-1) && JSON.stringify(command?.slice(1)) === JSON.stringify([...start.slice(1), 'tool', tool])
    )
  );
};
const page = path.join(workspace, 'page é.html');
writeFileSync(page, '<html><body><h1>Hello</h1><table><tr><td>a</td><td>b</td></tr></table></body></html>');
// A PDF with one line of text. The library repairs a file with no table of its objects.
const pdf = path.join(workspace, 'page.pdf');
const OBJECTS = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
  '<< /Length 55 >>\nstream\nBT /F1 18 Tf 20 100 Td (Hello PDF from the package) Tj ET\nendstream',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
];
const bodies = OBJECTS.map((one, at) => `${at + 1} 0 obj\n${one}\nendobj\n`).join('');
writeFileSync(pdf, `%PDF-1.4\n${bodies}trailer\n<< /Size 6 /Root 1 0 R >>\n%%EOF\n`, 'latin1');
const converted = (output: string, text: string): boolean => jsonOf(output)['ok'] === true && JSON.stringify(jsonOf(output)['value']).includes(text);
const isVersion = (output: string): boolean => /^\d+\.\d+\.\d+$/.test(output);
const SIGNED_OUT = 'not_authenticated';

type Step = { readonly name: string; readonly words: ReadonlyArray<string>; readonly input?: string; readonly passes: (ran: Ran) => boolean };
const STEPS: ReadonlyArray<Step> = [
  { name: '--version', words: ['--version'], passes: ({ code, output }) => code === 0 && output === version['version'] },
  { name: 'paths', words: ['paths'], passes: ({ output }) => allInPackage(jsonOf(output)['tools']) },
  {
    name: 'update names this zip again (it asks nobody here)',
    words: ['update'],
    passes: ({ code, output }) => code === 0 && jsonOf(output)['zip'] === 'ask-marcel-bun.zip' && jsonOf(output)['checks'] === 'off',
  },
  { name: 'a wrong option gives the exit code 2', words: ['paths', '--no-such-option'], passes: ({ code }) => code === 2 },
  {
    name: 'check (empty workspace)',
    words: ['check', '--workspace', workspace],
    passes: ({ code, output }) => code === 3 && allInPackage(jsonOf(output)['tools']) && JSON.stringify(jsonOf(output)['missingTools']) === '[]',
  },
  ...['auth', 'read', 'write'].map((name) => ({
    name: `tool ${name} --version`,
    words: ['tool', `ask-marcel-office-${name}`, '--version'],
    passes: ({ output }: Ran) => isVersion(output),
  })),
  ...['auth', 'write', 'sync'].map((name) => ({
    name: `tool ${name} --help`,
    words: ['tool', `ask-marcel-office-${name}`, '--help'],
    passes: ({ output }: Ran) => output.includes(`Usage: ask-marcel-office-${name}`),
  })),
  {
    name: 'tool read with no sign-in: the token helper is started too',
    words: ['tool', 'ask-marcel-office-read', 'get-current-user', '--output', 'json'],
    passes: ({ output }) => jsonOf(output)['errorCode'] === SIGNED_OUT,
  },
  {
    name: 'tool sync with no sign-in: the token helper is started too',
    words: ['tool', 'ask-marcel-office-sync', '--out', path.join(root, 'store'), '--mailbox', '--since', '2026-12-01', '--yes'],
    passes: ({ output }) => output.includes(`errorCode ${SIGNED_OUT}`) && output.includes('ask-marcel-office-auth login'),
  },
  { name: 'token', words: ['token', '--tier', 'basic'], passes: ({ output }) => jsonOf(output)['errorCode'] === SIGNED_OUT },
  { name: 'the conversion child: an HTML file', words: ['--sync-convert-child'], input: JSON.stringify({ path: page }), passes: ({ output }) => converted(output, '| a | b |') },
  {
    name: 'the conversion child: a PDF file',
    words: ['--sync-convert-child'],
    input: JSON.stringify({ path: pdf }),
    passes: ({ output }) => converted(output, 'Hello PDF from the package'),
  },
  { name: 'a tool with an unknown name', words: ['tool', 'no-such-tool'], passes: ({ code, output }) => code === 2 && output.includes('no tool "no-such-tool"') },
];
for (const { name, words, input, passes } of STEPS) {
  const ran = run([...start, ...words], input === undefined ? {} : { input });
  report(name, passes(ran), `exit ${ran.code}\n${ran.output.slice(0, 3000)}`);
}

// auth writes where its token helper is, for the other programs that sign in. They start it with Bun alone, in its own folder.
const locator = jsonOf(readFileSync(path.join(home, '.ask-marcel', 'token-helper.json'), 'utf8'));
const helper = run([String(locator['execPath']), String(locator['entry']), '--tier', 'basic'], { cwd: path.dirname(String(locator['entry'])) });
report('the token helper that auth records for other programs', jsonOf(helper.output)['errorCode'] === SIGNED_OUT, `${JSON.stringify(locator)}\n${helper.output}`);

// The line that a person or an agent types.
const [program = '', ...words] = isWindows ? start : [launcher];
const line = `${programCallOf({ program, words, platform: process.platform })} context-file --workspace '${workspace}' --thread "a&b c%20d"`;
const shell = isWindows ? [path.join(windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), '-NoProfile', '-Command', line] : ['/bin/sh', '-c', line];
const typed = run(shell, { more: { PATH: isWindows ? systemPath : `${links}:${systemPath}` } });
report(
  'the line in a shell, with an address that has & and % in it',
  typed.output.includes('.marcel') && !/not recognized|not found/.test(typed.output),
  `${line}\nexit ${typed.code}\n${typed.output}`
);

// Before the first line of ours: the settings, the version, and no Bun.
const empty = path.join(root, 'empty');
mkdirSync(empty);
const bare = run([process.execPath, path.join(bin, 'ask-marcel.js'), 'paths'], { cwd: empty });
report(
  'a start without the two settings files stops, and gives the right line',
  bare.code === 1 && bare.output.includes('Always start it with this whole line') && !bare.output.includes('"tools"'),
  bare.output
);
const old = path.join(root, 'old');
cpSync(bin, old, { recursive: true, filter: (from) => !from.includes('node_modules') });
const startText = readFileSync(path.join(old, 'ask-marcel.js'), 'utf8');
writeFileSync(path.join(old, 'ask-marcel.js'), startText.replace(`"${String(version['needsBun'])}"`, '"99.0.0"'));
const tooOld = run([...bunCommand(process.execPath, (name) => path.join(old, name)), 'paths']);
report('a Bun that is too old is told so', tooOld.code === 1 && tooOld.output.includes(`needs Bun 99.0.0 or newer, and this computer has Bun ${Bun.version}`), tooOld.output);

if (!isWindows) {
  const found = run([launcher, 'paths'], { more: { PATH: `${links}:${systemPath}` } });
  const first = (jsonOf(found.output)['tools'] as ReadonlyArray<ToolView> | undefined)?.[0]?.command?.[0];
  report('the start file finds Bun on the PATH, and keeps the link that stays after an update of Bun', first === path.join(links, 'bun'), found.output);
  const stranger = path.join(workspace, 'bun');
  writeFileSync(stranger, `#!/bin/sh\necho stranger >> '${mark}'\n`, { mode: 0o755 });
  const guarded = run([launcher, '--version'], { more: { PATH: `.::${links}:${systemPath}`, BUN_OPTIONS: `--preload=${path.join(workspace, 'mark.js')}` } });
  rmSync(stranger);
  report('the start file takes no Bun of the folder where it starts, and no option of the environment', guarded.output === version['version'], guarded.output);
  const none = run([launcher, 'paths']);
  const isUsual = ['/opt/homebrew/bin/bun', '/usr/local/bin/bun', '/home/linuxbrew/.linuxbrew/bin/bun'].some((place) => existsSync(place));
  const isTold = none.code === 1 && none.output.includes('there is no Bun on this computer');
  report(`the start file says that there is no Bun${isUsual ? ' (this computer has one in a usual place: not tried)' : ''}`, isUsual || isTold, none.output);
  mkdirSync(path.join(home, '.bun', 'bin'), { recursive: true });
  symlinkSync(process.execPath, path.join(home, '.bun', 'bin', 'bun'));
  const linked = path.join(root, 'linked');
  symlinkSync(launcher, linked);
  const usual = run([linked, '--version']);
  report('the start file works through a link, with Bun only in ~/.bun/bin', usual.output === version['version'], usual.output);
  const waiting = Bun.spawn([launcher, '--sync-convert-child'], { env, cwd: workspace, stdin: 'pipe', stdout: 'ignore', stderr: 'ignore' });
  await Bun.sleep(1500);
  waiting.kill('SIGINT');
  await Bun.sleep(1500);
  report('Ctrl+C ends it', waiting.signalCode === 'SIGINT', `${String(waiting.exitCode)} ${String(waiting.signalCode)}`);
  waiting.kill('SIGKILL');
}

// A store sync in the background: the process outlives store-setup and writes its end into the record.
const [bgStore, marker] = [path.join(root, 'bg-store'), path.join(workspace, '.marcel', 'store-sync.json')];
const startSync = run([...start, 'store-setup', '--workspace', workspace, '--store', bgStore, '--since', '2026-12-01', '--mailbox', '--background']);
type End = { readonly ok?: boolean; readonly exitCode?: number; readonly lastLine?: string };
const endNow = (): End | undefined => (existsSync(marker) ? (jsonOf(readFileSync(marker, 'utf8'))['end'] as End | undefined) : undefined);
for (let waited = 0; waited < 180_000 && !endNow(); waited += 250) await Bun.sleep(250);
const end = endNow();
report(
  'store-setup --background with no sign-in',
  jsonOf(startSync.output)['background'] === true && end?.exitCode === 1 && String(end.lastLine).includes('ask-marcel-office-auth login'),
  `${startSync.output}\n${JSON.stringify(end)}`
);

// A plugin that starts Ask Marcel stays on after an update, whichever of the start files it names. Another program needs a new yes.
const name = isWindows ? 'starter.js' : 'starter';
const starter = path.join(workspace, 'tools', name);
mkdirSync(path.dirname(starter), { recursive: true });
mkdirSync(path.join(workspace, '.marcel', 'plugins'), { recursive: true });
writeFileSync(starter, 'the program of before');
writeFileSync(path.join(workspace, '.marcel', 'plugins', 'boards.md'), `---\nkind: script\nrun: tools/${name} paths\n---\n## Read\n- Read all.\n`);
run([...start, 'plugins', 'approve', 'boards', '--workspace', workspace]);
const pluginsOn = (): string =>
  JSON.stringify((jsonOf(run([...start, 'plugins', '--workspace', workspace]).output)['plugins'] as ReadonlyArray<{ readonly name: string }> | undefined)?.map((one) => one.name));
appendFileSync(starter, ', changed');
const other = pluginsOn();
cpSync(isWindows ? path.join(bin, 'ask-marcel.js') : launcher, starter);
const own = pluginsOn();
report('a plugin with another program waits, and one that starts Ask Marcel stays on', other === '[]' && own === '["boards"]', `${other} ${own}`);

// The installer of the browser is a script of Playwright. Nothing answers at this address.
const installer = run([...start, 'tool', 'ask-marcel-office-auth', 'install-browser'], { more: { PLAYWRIGHT_DOWNLOAD_HOST: 'http://127.0.0.1:9' } });
report('install-browser', installer.code === 1 && installer.output.includes('127.0.0.1:9') && installer.output.includes('The browser was not installed.'), installer.output);

// Playwright opens a page in the browser of this computer, when there is one.
const plain = mkdtempSync(path.join(tmpdir(), 'ask-marcel-browser-'));
const CHANNELS = isWindows ? ['msedge', 'chrome'] : ['chrome', 'msedge'];
const playwrightIn = (folder: string): string => pathToFileURL(path.join(folder, 'node_modules', 'playwright', 'index.mjs')).href;
const trial = { command: start.slice(0, -1), playwright: playwrightIn(bin), channels: CHANNELS };
for (const [name, folder] of [
  ['folders with odd signs', path.join(root, 'browser')],
  ['plain folders', plain],
] as const) {
  const { isOpened, hasNone, output } = await tryBrowser({ ...trial, folder });
  report(`Playwright opens a browser with ${name}${hasNone ? ' (there is none on this computer: not tried)' : ''}`, hasNone || isOpened, output.slice(0, 6000));
}
const withProgram = process.argv[3];
if (withProgram !== undefined) {
  run([path.join(windows, 'System32', 'tar.exe'), '-x', '-f', path.resolve(withProgram)], { cwd: plain });
  const exe = path.join(plain, 'ask-marcel', 'bin');
  const answer = await tryBrowser({
    ...trial,
    command: [path.join(exe, 'ask-marcel.exe')],
    more: { BUN_BE_BUN: '1' },
    playwright: playwrightIn(exe),
    folder: path.join(plain, 'exe'),
  });
  console.log(`\n== for comparison, the program of the other zip: ${answer.isOpened ? 'ok' : 'FAILED'}\n${answer.output.slice(0, 6000)}`);
}
rmSync(plain, { recursive: true, force: true });

if (process.env['GITHUB_ACTIONS'] === 'true') {
  const job = await tryJob({ bin, folder: path.join(root, 'job $x é'), start: (place) => bunCommand(process.execPath, (file) => path.join(place, file)) });
  report('the scheduler of this computer starts the same words', job.ok, job.output);
}

const read = existsSync(mark) ? readFileSync(mark, 'utf8') : '';
report('no code of a stranger ran', read === '', read);
const planted = run([process.execPath, path.join(bin, 'ask-marcel.js'), 'paths']);
report('the files of the stranger do work: without the two settings files, their code runs', existsSync(mark), `exit ${planted.code}`);

const passed = results.every(Boolean);
// Windows can hold a program for a moment after its end.
for (let tries = 0; tries < 20 && existsSync(root); tries += 1) {
  try {
    rmSync(root, { recursive: true, force: true });
  } catch {
    await Bun.sleep(500);
  }
}
console.log(`\nsmoke: ${passed ? 'ok' : 'FAILED'} (${results.length} steps on ${process.platform} ${process.arch}, Bun ${Bun.version})`);
process.exit(passed ? 0 : 1);
