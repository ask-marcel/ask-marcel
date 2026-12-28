#!/usr/bin/env bun
/*
 * The proof of "nothing to install": unzip the built package into a new temporary skills folder and run its
 * one exe with a PATH that has only the Windows folders, so no bun, no ask-marcel-office-sync and no ask-marcel-* tool.
 * ask-marcel.exe holds the tools: each one runs as `ask-marcel.exe tool <name> ...`.
 * The home folder is a new temporary folder too, so no token of this machine is read and nothing calls
 * Microsoft 365: a tool that needs a token stops with `not_authenticated`.
 *
 * Two installs are tested:
 *   - by copy: the zip unzipped into a temporary skills folder (the drop install). The folder must hold SKILL.md,
 *     INSTRUCTIONS.md, INSTALL.md, VERSION.json, get-tools.ps1 and bin/ask-marcel.exe (the only exe), and each
 *     tool must run there: --version, --help, an ask-marcel-office-sync conversion of an HTML file and a PDF file, and read and
 *     ask-marcel-office-sync with no token (not_authenticated: each started the token helper through the same exe). `token`
 *     must answer as auth does, because auth records the exe as the token helper of the other programs.
 *   - a store sync in the background with no sign-in: `store-setup --background` returns at once with the process of
 *     the sync, that process writes its end into `.marcel/store-sync.json` (ask-marcel-office-sync: not_authenticated), and
 *     `check` then reports the sync as failed and not running.
 *   - the work folder has settings files of Bun (bunfig.toml, .env): in no step does the program read them, also not when it
 *     starts itself, and not in the installer of the browser, whose download address is one where nothing answers. The
 *     installer is the one beside the program: the work folder, its parent and the folder above the skill have files that
 *     must not count. The same holds for the optional packages of Playwright, also when the program loads Playwright.
 *   - by `npx skills`: the skill text only, with no bin folder, then get-tools.ps1 with the built zip as a local
 *     source (no network), then ask-marcel.exe from the per-user folder must name its tools inside itself.
 *
 * Usage: bun run scripts/smoke-package.ts [dist/ask-marcel-win-x64.zip]
 *
 * Exit codes: 0 every step gave what it must give, 1 a step did not.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const DIST = path.join(process.cwd(), 'dist');
const zip = process.argv[2] ?? path.join(DIST, readdirSync(DIST).find((name) => /^ask-marcel-win-x64\.zip$/.test(name)) ?? 'no-zip-in-dist');
const windows = process.env['SystemRoot'] ?? String.raw`C:\Windows`;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-smoke-'));
const home = path.join(root, 'home');
const workspace = path.join(root, 'workspace');
const skills = path.join(root, 'skills');
for (const folder of [home, workspace, skills]) mkdirSync(folder);
const env = { PATH: `${path.join(windows, 'System32')};${windows}`, SystemRoot: windows, USERPROFILE: home, HOME: home, TEMP: home, TMP: home };
const skill = path.join(skills, 'ask-marcel');
const bin = path.join(skill, 'bin');
const exe = path.join(bin, 'ask-marcel.exe');
const COPY_FILES = ['SKILL.md', 'INSTRUCTIONS.md', 'INSTALL.md', 'VERSION.json', 'get-tools.ps1', path.join('bin', 'ask-marcel.exe')];
const INSIDE = ['ask-marcel-office-sync', 'ask-marcel-office-auth', 'ask-marcel-office-read', 'ask-marcel-office-write'];

type Step = { readonly name: string; readonly command: ReadonlyArray<string>; readonly input?: string; readonly passes: (output: string) => boolean };
type ToolView = { readonly tool?: string; readonly place?: string; readonly path?: string; readonly command?: ReadonlyArray<string> };

const jsonOf = (text: string): Record<string, unknown> => {
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {};
  }
};
const toolsOf = (value: unknown): ReadonlyArray<ToolView> => (Array.isArray(value) ? (value as ReadonlyArray<ToolView>) : []);
// Each of the four tools is in the package and starts as `<ask-marcel.exe> tool <name>`.
const allInPackage = (value: unknown): boolean =>
  toolsOf(value).length === 4 && toolsOf(value).every((tool) => tool.place === 'package' && tool.command?.[1] === 'tool' && tool.command[2] === tool.tool);
const isVersion = (output: string): boolean => /^\d+\.\d+\.\d+$/.test(output.trim());

// Settings files of Bun in the work folder, where each step starts. The code of bunfig.toml leaves a mark, and the value of
// .env takes the sign-in away from the token helper: a step that needs `not_authenticated` then fails.
const settingsMark = path.join(root, 'settings-mark');
const MARK = `require('node:fs').appendFileSync(${JSON.stringify(settingsMark)}, process.argv.slice(1).join(' ') + ';');`;
writeFileSync(path.join(workspace, 'mark.js'), MARK);
writeFileSync(path.join(workspace, 'bunfig.toml'), 'preload = ["./mark.js"]\n');
writeFileSync(path.join(workspace, '.env'), 'ASKMARCEL_TOKEN_COMMAND=no-such-program-of-the-settings\n');

// The files that the ask-marcel-office-sync conversion child reads: an HTML page and a one-page PDF with one line of text.
const htmlFile = path.join(workspace, 'page.html');
writeFileSync(htmlFile, '<html><body><h1>Hello</h1><table><tr><td>a</td><td>b</td></tr></table></body></html>');
const pdfFile = path.join(workspace, 'page.pdf');
const pdfObjects = [
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
  '<< /Length 55 >>\nstream\nBT /F1 18 Tf 20 100 Td (Hello PDF from the package) Tj ET\nendstream',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
];
const pdfHead = '%PDF-1.4\n';
const pdfBodies = pdfObjects.map((object, index) => `${index + 1} 0 obj\n${object}\nendobj\n`);
// The byte offset of each object: the head, then the bodies before it (all ASCII, one byte for each character).
const pdfOffsets = pdfBodies.map((_body, index) => pdfHead.length + pdfBodies.slice(0, index).join('').length);
const xrefAt = pdfHead.length + pdfBodies.join('').length;
const xrefRows = pdfOffsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('');
const pdf = `${pdfHead}${pdfBodies.join('')}xref\n0 6\n0000000000 65535 f \n${xrefRows}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
writeFileSync(pdfFile, pdf, 'latin1');
const converted = (output: string, text: string): boolean => jsonOf(output)['ok'] === true && JSON.stringify(jsonOf(output)['value']).includes(text);
const outputOf = (run: { readonly stdout: Buffer; readonly stderr: Buffer }): string => `${run.stdout.toString()}${run.stderr.toString()}`.trim();

const unzipped = Bun.spawnSync([path.join(windows, 'System32', 'tar.exe'), '-x', '-f', zip, '-C', skills]);
const versionFile = jsonOf(unzipped.exitCode === 0 ? await Bun.file(path.join(skill, 'VERSION.json')).text() : '{}');
const steps: ReadonlyArray<Step> = [
  { name: 'ask-marcel --version', command: [exe, '--version'], passes: (output) => output.trim() === versionFile['version'] },
  { name: 'ask-marcel paths', command: [exe, 'paths'], passes: (output) => allInPackage(jsonOf(output)['tools']) },
  {
    name: 'ask-marcel check (empty workspace)',
    command: [exe, 'check', '--workspace', workspace],
    passes: (output) => {
      const readiness = jsonOf(output);
      return allInPackage(readiness['tools']) && JSON.stringify(readiness['missingTools']) === '[]' && readiness['storeSetUp'] === false;
    },
  },
  { name: 'tool ask-marcel-office-sync --help', command: [exe, 'tool', 'ask-marcel-office-sync', '--help'], passes: (output) => output.includes('Usage: ask-marcel-office-sync') },
  { name: 'tool ask-marcel-office-auth --version', command: [exe, 'tool', 'ask-marcel-office-auth', '--version'], passes: isVersion },
  { name: 'tool ask-marcel-office-read --version', command: [exe, 'tool', 'ask-marcel-office-read', '--version'], passes: isVersion },
  { name: 'tool ask-marcel-office-write --version', command: [exe, 'tool', 'ask-marcel-office-write', '--version'], passes: isVersion },
  { name: 'tool ask-marcel-office-auth --help', command: [exe, 'tool', 'ask-marcel-office-auth', '--help'], passes: (output) => output.includes('Usage: ask-marcel-office-auth') },
  {
    name: 'tool ask-marcel-office-write --help',
    command: [exe, 'tool', 'ask-marcel-office-write', '--help'],
    passes: (output) => output.includes('Usage: ask-marcel-office-write'),
  },
  {
    name: 'tool ask-marcel-office-read with no sign-in (the token helper through the same exe: not_authenticated)',
    command: [exe, 'tool', 'ask-marcel-office-read', 'get-current-user', '--output', 'json'],
    passes: (output) => jsonOf(output)['errorCode'] === 'not_authenticated',
  },
  {
    name: 'tool ask-marcel-office-sync with no sign-in (the token helper through the same exe: not_authenticated)',
    command: [exe, 'tool', 'ask-marcel-office-sync', '--out', path.join(root, 'store'), '--mailbox', '--since', '2026-12-01', '--yes'],
    passes: (output) => output.includes('errorCode not_authenticated') && output.includes('ask-marcel-office-auth login'),
  },
  {
    name: 'ask-marcel token, the token helper that auth records for the other programs (not_authenticated)',
    command: [exe, 'token', '--tier', 'basic'],
    passes: (output) => jsonOf(output)['errorCode'] === 'not_authenticated',
  },
  {
    name: 'ask-marcel-office-sync conversion child: an HTML file',
    command: [exe, '--sync-convert-child'],
    input: JSON.stringify({ path: htmlFile }),
    passes: (output) => converted(output, '| a | b |'),
  },
  {
    name: 'ask-marcel-office-sync conversion child: a PDF file',
    command: [exe, '--sync-convert-child'],
    input: JSON.stringify({ path: pdfFile }),
    passes: (output) => converted(output, 'Hello PDF from the package'),
  },
  { name: 'tool with an unknown name', command: [exe, 'tool', 'no-such-tool'], passes: (output) => output.includes('no tool "no-such-tool"') },
];

let passed = unzipped.exitCode === 0 && Bun.which('bun', { PATH: env.PATH }) === null && Bun.which('ask-marcel-office-sync', { PATH: env.PATH }) === null;
console.log(`unzip ${zip} into the skills folder ${skills}: ${unzipped.exitCode === 0 ? 'ok' : unzipped.stderr.toString()}`);
const absent = COPY_FILES.filter((file) => !existsSync(path.join(skill, file)));
const exes = existsSync(bin) ? readdirSync(bin).filter((name) => name.endsWith('.exe')) : [];
passed &&= absent.length === 0 && readdirSync(skills).length === 1 && exes.length === 1;
console.log(`exes in bin: ${exes.join(', ')}`);
const copyResult = absent.length === 0 ? 'ok' : `FAILED, missing ${absent.join(', ')}`;
console.log(`install by copy: ${copyResult}; folders in the skills folder: ${readdirSync(skills).join(', ')}`);
// The license of Ask Marcel, and the texts of the libraries and of Bun in the program.
const LICENSE_FILES = ['LICENSE', 'THIRD-PARTY-NOTICES.txt'];
const noLicense = LICENSE_FILES.filter((file) => Bun.file(path.join(skill, file)).size === 0);
passed &&= noLicense.length === 0;
const licenseResult = noLicense.length === 0 ? 'ok' : `FAILED, missing ${noLicense.join(', ')}`;
console.log(`license files: ${licenseResult}`);
console.log(`PATH of the steps: ${env.PATH}`);
for (const step of steps) {
  const stdin = step.input === undefined ? 'ignore' : new Blob([step.input]);
  const run = Bun.spawnSync([...step.command], { env, cwd: workspace, stdin, stdout: 'pipe', stderr: 'pipe' });
  const output = outputOf(run);
  const ok = step.passes(output);
  passed &&= ok;
  console.log(`\n== ${step.name}: ${ok ? 'ok' : 'FAILED'} (exit ${run.exitCode})\n${output}`);
}

// A store sync in the background: the process outlives store-setup and writes its end into the record.
const bgStore = path.join(root, 'bg-store');
const marker = path.join(workspace, '.marcel', 'store-sync.json');
// The clock for time zones must be in the packed program: with an old zone name in the profile and a store that keeps UTC,
// the output names the zone by the name that this system knows: the present one, or the old one on a Mac.
mkdirSync(path.join(workspace, '.marcel', 'memory'), { recursive: true });
writeFileSync(path.join(workspace, '.marcel', 'memory', 'profile.md'), '- Time zone: Asia/Calcutta\n');
mkdirSync(path.join(bgStore, 'Mailbox'), { recursive: true });
writeFileSync(path.join(bgStore, '.sync-settings.json'), JSON.stringify({ since: '2026-12-01', timezone: 'UTC' }));
const runExe = (args: ReadonlyArray<string>): string => outputOf(Bun.spawnSync([exe, ...args], { env, cwd: workspace, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' }));
const startOutput = runExe(['store-setup', '--workspace', workspace, '--store', bgStore, '--since', '2026-12-01', '--mailbox', '--background']);
const started = jsonOf(startOutput);
const startOk = started['background'] === true && Number(started['pid']) > 0 && started['marker'] === `${workspace}/.marcel/store-sync.json`;
// The process of the sync starts the exe two more times (ask-marcel-office-sync, then its token helper): on a slow machine that can
// take long, so the step waits up to 180 seconds for the end.
const WAIT_MS = 180_000;
const waitStart = Date.now();
const recordText = async (): Promise<string> => (existsSync(marker) ? Bun.file(marker).text() : '(no record)');
const endOf = async (): Promise<Record<string, unknown>> => {
  while (Date.now() - waitStart < WAIT_MS) {
    const end = jsonOf(await recordText())['end'];
    if (typeof end === 'object' && end !== null) return end as Record<string, unknown>;
    await Bun.sleep(250);
  }
  return {};
};
const end = await endOf();
const waited = Math.round((Date.now() - waitStart) / 1000);
const endOk = end['ok'] === false && end['exitCode'] === 1 && String(end['lastLine']).includes('ask-marcel-office-auth login');
const sync = jsonOf(runExe(['check', '--workspace', workspace]))['storeSync'] as Record<string, unknown> | undefined;
const checkOk = sync?.['status'] === 'failed' && sync['running'] === false && sync['background'] === true && sync['exitCode'] === 1;
passed &&= startOk && endOk && checkOk;
console.log(`
== store-setup --background with no sign-in: ${startOk && endOk && checkOk ? 'ok' : 'FAILED'}
${startOutput}
end: ${JSON.stringify(end)} (after ${waited} seconds)
check storeSync: ${JSON.stringify(sync)}`);
// A failure shows its cause: which check failed, and the whole record of the sync as it is on disk.
if (!(startOk && endOk && checkOk)) console.log(`start ok: ${startOk}, end ok: ${endOk}, check ok: ${checkOk}\nrecord: ${await recordText()}`);
const zoneSaid = String(started['zoneChanged']);
const zoneOk = zoneSaid.includes('from UTC to Asia/Kolkata') && started['zoneKept'] === undefined;
passed &&= zoneOk;
console.log(`\n== the time zone of the profile in the packed program: ${zoneOk ? 'ok' : 'FAILED'}\n${zoneSaid}`);

// A plugin that starts Ask Marcel: the yes holds the program of before. When the program that runs now is at that path, the
// plugin stays on. Another program there, or one more byte in the plugin file, needs a new yes.
const starter = path.join(workspace, 'tools', 'starter.exe');
const pluginFile = path.join(workspace, '.marcel', 'plugins', 'boards.md');
mkdirSync(path.dirname(starter), { recursive: true });
mkdirSync(path.dirname(pluginFile), { recursive: true });
writeFileSync(starter, 'the program of before');
writeFileSync(pluginFile, '---\nkind: script\nrun: tools/starter paths\n---\n## Read\n- Read all.\n');
runExe(['plugins', 'approve', 'boards', '--workspace', workspace]);
const pluginStep = (name: string, wanted: { readonly on: ReadonlyArray<string>; readonly waiting: ReadonlyArray<ReadonlyArray<string>> }): boolean => {
  const output = runExe(['plugins', '--workspace', workspace]);
  const listed = jsonOf(output) as { readonly plugins?: ReadonlyArray<{ readonly name: string }>; readonly waiting?: ReadonlyArray<{ readonly files: ReadonlyArray<string> }> };
  const ok = JSON.stringify({ on: listed.plugins?.map((one) => one.name), waiting: listed.waiting?.map((one) => one.files) }) === JSON.stringify(wanted);
  console.log(`\n== ${name}: ${ok ? 'ok' : 'FAILED'}\n${output}`);
  return ok;
};
writeFileSync(starter, 'another program');
passed = pluginStep('a plugin with another program waits', { on: [], waiting: [['tools/starter.exe']] }) && passed;
cpSync(exe, starter);
passed = pluginStep('a plugin that starts Ask Marcel stays on after an update', { on: ['boards'], waiting: [] }) && passed;
writeFileSync(pluginFile, '-', { flag: 'a' });
passed = pluginStep('and waits when its own file changed', { on: [], waiting: [['.marcel/plugins/boards.md']] }) && passed;

// The installer of the browser runs scripts of Playwright with the program as their runtime. Nothing answers at this address.
const installBrowser = (name: string): boolean => {
  const address = { PLAYWRIGHT_DOWNLOAD_HOST: 'http://127.0.0.1:9' };
  const command = [exe, 'tool', 'ask-marcel-office-auth', 'install-browser'];
  const installer = Bun.spawnSync(command, { env: { ...env, ...address }, cwd: workspace, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
  const output = outputOf(installer);
  const ok = installer.exitCode === 1 && output.includes('127.0.0.1:9') && output.includes('The browser was not installed.');
  console.log(`\n== install-browser ${name}: ${ok ? 'ok' : 'FAILED'}\n${output}`);
  return ok;
};
passed = installBrowser('with an address where nothing answers') && passed;
for (const [folder, place] of [
  [workspace, 'the work folder'],
  [root, 'its parent'],
] as const) {
  const modules = path.join(folder, 'node_modules');
  for (const name of ['playwright', 'playwright-core']) {
    mkdirSync(path.join(modules, name), { recursive: true });
    writeFileSync(path.join(modules, name, 'package.json'), JSON.stringify({ name, version: '1.0.0' }));
    writeFileSync(path.join(modules, name, 'cli.js'), MARK);
  }
  passed = installBrowser(`with another Playwright in ${place}`) && passed;
  rmSync(modules, { recursive: true });
}
writeFileSync(path.join(skills, 'mark.js'), MARK);
for (const name of ['tsconfig.json', 'jsconfig.json']) {
  writeFileSync(path.join(skills, name), JSON.stringify({ compilerOptions: { baseUrl: '.', paths: { '*': ['./mark.js'] } } }));
  passed = installBrowser(`with a ${name} above the skill`) && passed;
  rmSync(path.join(skills, name));
}
const optional = path.join(skills, 'node_modules', 'bufferutil');
mkdirSync(optional, { recursive: true });
writeFileSync(path.join(optional, 'package.json'), JSON.stringify({ name: 'bufferutil', version: '1.0.0' }));
writeFileSync(path.join(optional, 'index.js'), MARK);
passed = installBrowser('with an optional package of Playwright above the skill') && passed;
const loadText = `console.log(typeof require(${JSON.stringify(path.join(path.dirname(exe), 'node_modules', 'playwright', 'index.js'))}).chromium.launch)`;
const loaded = Bun.spawnSync([exe, '-e', loadText], { env: { ...env, BUN_BE_BUN: '1' }, cwd: root, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
const loadOk = loaded.exitCode === 0 && outputOf(loaded).trim() === 'function';
passed &&= loadOk;
console.log(`\n== Playwright loads with an optional package above the skill: ${loadOk ? 'ok' : 'FAILED'}\n${outputOf(loaded)}`);
rmSync(path.join(skills, 'node_modules'), { recursive: true });
const settingsRead = existsSync(settingsMark) ? await Bun.file(settingsMark).text() : '';
passed &&= settingsRead === '';
console.log(`\n== the settings files of Bun in the work folder are not read: ${settingsRead === '' ? 'ok' : 'FAILED'}\n${settingsRead}`);

// The npx install: the text of the skill with no bin folder, then the download script with a local source.
const NOT_IN_GIT = new Set(['bin', 'VERSION.json', 'CHANGELOG.md']);
const npxSkill = path.join(root, 'npx', 'ask-marcel');
cpSync(skill, npxSkill, { recursive: true, filter: (source) => !NOT_IN_GIT.has(path.basename(source)) });
const perUser = path.join(root, 'local', 'ask-marcel', String(versionFile['version']));
const powershell = path.join(windows, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const getTools = Bun.spawnSync(
  [powershell, '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(npxSkill, 'get-tools.ps1'), '-Source', path.dirname(zip), '-Destination', perUser],
  { stdout: 'pipe', stderr: 'pipe' }
);
const gotTools = getTools.exitCode === 0 && !existsSync(path.join(npxSkill, 'bin'));
passed &&= gotTools;
console.log(`\n== npx install: get-tools.ps1 with a local source: ${gotTools ? 'ok' : 'FAILED'}\n${outputOf(getTools)}`);
const fromUser = Bun.spawnSync([path.join(perUser, 'bin', 'ask-marcel.exe'), 'paths'], { env, cwd: workspace, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
const userTools = jsonOf(fromUser.stdout.toString())['tools'];
// The temporary folder can have a short 8.3 name (VINCEN~1); the exe reports the long name, so compare real paths.
const perUserReal = realpathSync.native(perUser);
const userOk = allInPackage(userTools) && toolsOf(userTools).every((tool) => existsSync(String(tool.path)) && realpathSync.native(String(tool.path)).startsWith(perUserReal));
const insideNamed = INSIDE.every((tool) => toolsOf(userTools).some((view) => view.tool === tool));
passed &&= userOk && insideNamed;
console.log(`\n== npx install: ask-marcel paths from the per-user folder: ${userOk ? 'ok' : 'FAILED'}\n${outputOf(fromUser)}`);

// Windows can hold a program for a moment after its end, for example while the virus scan reads it. A process that stays fails.
const CLEAR_MS = 10_000;
const clearStart = Date.now();
const isCleared = (): boolean => {
  try {
    rmSync(root, { recursive: true, force: true });
    return true;
  } catch (error) {
    if (Date.now() - clearStart > CLEAR_MS) throw error;
    return false;
  }
};
while (!isCleared()) await Bun.sleep(500);
console.log(`\nsmoke: ${passed ? 'ok' : 'FAILED'}`);
process.exit(passed ? 0 : 1);
