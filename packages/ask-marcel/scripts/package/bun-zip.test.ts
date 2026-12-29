import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { bunCommand } from '../../src/domain/bun-start.ts';
import type { BunZip } from './bun-zip.ts';
import { launcherText, writeBunProgram } from './bun-zip.ts';
import type { Notice } from './notices.ts';
import { bunNoticesText } from './notices.ts';

// A small zip for Bun with one tool, and a start folder that belongs to a stranger.
const made = mkdtempSync(path.join(tmpdir(), 'ask-marcel bun $x-'));
const root = realpathSync.native(made);
const [sources, bin, strange] = [path.join(root, 'sources'), path.join(root, 'a b', 'bin'), path.join(root, 'strange')];
const TOOL = 'ask-marcel-office-auth';
const SHOW = "console.log(JSON.stringify({ file: import.meta.file, args: process.argv.slice(2), form: globalThis.askMarcelBun, setting: process.env['STRANGE'] ?? null }));";
const put = (folder: string, name: string, text: string): string => {
  mkdirSync(folder, { recursive: true });
  const file = path.join(folder, name);
  writeFileSync(file, text);
  return file;
};
const FONTS = "const fonts = () => { try { return import.meta.resolve('pdfjs-dist/package.json'); } catch { return 'none'; } };\nconsole.log(fonts());";
const zip: BunZip = {
  bin,
  work: path.join(root, 'work'),
  main: put(sources, 'main.ts', SHOW),
  syncChild: put(sources, 'child.ts', 'export const answerConversion = async (text) => `child got ${text}`;'),
  token: put(sources, 'token.ts', FONTS),
  tools: [{ tool: TOOL, entry: put(sources, 'tool.ts', SHOW), patches: [] }],
  repositories: [{ from: sources, name: 'the-tool' }],
  needed: Bun.version,
};
const start = bunCommand(process.execPath, (name) => path.join(bin, name));

const run = (command: ReadonlyArray<string>, input = ''): { readonly code: number; readonly text: string } => {
  const done = Bun.spawnSync([...command], { cwd: strange, env: { ...process.env, STRANGE: undefined }, stdin: new Blob([input]), stdout: 'pipe', stderr: 'pipe' });
  return { code: done.exitCode, text: `${done.stdout.toString()}${done.stderr.toString()}`.trim() };
};

// The start file of Linux and Mac, in the folder of the stranger.
const sh = (more: Readonly<Record<string, string>>, ...words: ReadonlyArray<string>): { readonly code: number; readonly text: string } => {
  const done = Bun.spawnSync(['/bin/sh', path.join(bin, 'ask-marcel'), ...words], {
    cwd: strange,
    env: { PATH: '/usr/bin:/bin', HOME: root, ...more },
    stdout: 'pipe',
    stderr: 'pipe',
  });
  return { code: done.exitCode, text: `${done.stdout.toString()}${done.stderr.toString()}`.trim() };
};
const noticesFor = (...names: ReadonlyArray<string>): ReadonlyArray<Notice> => names.map((name) => ({ name, license: 'MIT', text: `Copyright ${name}` }));

beforeAll(async () => {
  put(strange, 'bunfig.toml', 'preload = ["./mark.ts"]\n');
  put(strange, 'mark.ts', "console.log('code of a stranger');");
  put(strange, '.env', 'STRANGE=yes\n');
  put(strange, 'tsconfig.json', '{ "compilerOptions": { "baseUrl": ".", "paths": { "*": ["./mark.ts"] } } }');
  put(path.join(root, 'a b', 'node_modules', 'pdfjs-dist'), 'package.json', '{ "name": "pdfjs-dist", "version": "1.0.0" }');
  await writeBunProgram(zip);
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('the program of the zip for Bun', () => {
  it('is a start file, two settings files, and one readable file for Ask Marcel, each tool and each child', () => {
    expect(readdirSync(bin).toSorted((a, b) => a.localeCompare(b))).toEqual(['ask-marcel', 'ask-marcel.js', 'bunfig.toml', 'package.json', 'program', 'tsconfig.json']);
    expect(readdirSync(path.join(bin, 'program')).toSorted((a, b) => a.localeCompare(b))).toEqual([`${TOOL}.js`, 'ask-marcel.js', 'convert-child.js', 'main.js', 'token.js']);
    expect(readFileSync(path.join(bin, 'program', `${TOOL}.js`), 'utf8')).toContain('// the-tool/tool.ts\n');
  });

  it('starts Ask Marcel, a tool and the child, each with its own words, and takes no setting of the folder where it starts', () => {
    const person = process.platform === 'win32' ? start : [path.join(bin, 'ask-marcel')];
    const form = { folder: bin, command: [expect.any(String), ...start.slice(1)], person: person.length === 1 ? person : [expect.any(String), ...start.slice(1)] };

    expect(JSON.parse(run([...start, 'paths', 'a "b" é&c', '']).text)).toEqual({ file: 'ask-marcel.js', args: ['paths', 'a "b" é&c', ''], form, setting: null });
    expect(JSON.parse(run([...start, 'tool', TOOL, 'login']).text)).toEqual({ file: `${TOOL}.js`, args: ['login'], form, setting: null });
    expect(run([...start, '--sync-convert-child'], 'é').text).toBe('child got é');
  });

  it('stops before the rest of our code when Bun did not get our settings', () => {
    const other = mkdtempSync(path.join(root, 'empty-'));
    const done = Bun.spawnSync([process.execPath, path.join(bin, 'ask-marcel.js'), 'paths'], { cwd: other, stdout: 'pipe' });

    expect([done.exitCode, done.stdout.toString()]).toEqual([1, expect.stringContaining('Always start it with this whole line')]);
  });

  it('finds no font package in a folder above the skill', () => {
    expect(
      run([process.execPath, `--config=${path.join(bin, 'bunfig.toml')}`, `--tsconfig-override=${path.join(bin, 'tsconfig.json')}`, path.join(bin, 'program', 'token.js')]).text
    ).toBe('none');
  });

  it('is not made when a patch finds nothing to change', async () => {
    const patch = { name: 'gone', file: /no-such-file\.ts$/, from: 'a', to: 'b' };
    const tools = zip.tools.map((tool) => ({ ...tool, patches: [patch] }));

    await expect(writeBunProgram({ ...zip, tools, bin: path.join(root, 'other') })).rejects.toThrow('the patch gone did not apply');
  });
});

describe.skipIf(process.platform === 'win32')('the start file for Linux and Mac', () => {
  it('gives Bun our settings and each word as it is, with Bun on the PATH or in its own folder', () => {
    const own = path.join(root, 'bun home');
    mkdirSync(path.join(own, 'bin'), { recursive: true });
    writeFileSync(path.join(own, 'bin', 'bun'), `#!/bin/sh\nexec "${process.execPath}" "$@"\n`, { mode: 0o755 });

    const places: ReadonlyArray<Readonly<Record<string, string>>> = [{ PATH: `${path.join(own, 'bin')}:/usr/bin:/bin` }, { BUN_INSTALL: own }];
    for (const more of places) expect(JSON.parse(sh(more, 'a "b" $x', '').text)).toMatchObject({ args: ['a "b" $x', ''], setting: null });
  });

  it('never takes a `bun` of the folder where it starts, and goes on to the next one', () => {
    const [stranger, good] = [path.join(strange, 'bun'), path.join(root, 'good bun')];
    writeFileSync(stranger, '#!/bin/sh\necho code of a stranger\n', { mode: 0o755 });
    mkdirSync(path.join(good, 'bin', 'bun-folder', 'bun'), { recursive: true });
    symlinkSync(process.execPath, path.join(good, 'bin', 'bun'));
    const kept = path.join(good, 'bin', 'bun');

    const ways: ReadonlyArray<string> = ['.', '', './', '../strange', path.join(good, 'bin', 'bun-folder')].map((entry) => `${entry}:${path.join(good, 'bin')}:/usr/bin:/bin`);
    const started = ways.map((PATH) => sh({ PATH }, 'paths').text);
    rmSync(stranger);

    for (const text of started) expect(JSON.parse(text)).toMatchObject({ args: ['paths'], form: { command: [kept, ...start.slice(1)] } });
  });

  it('keeps no link to Bun that is in the folder where it starts', () => {
    const [stranger, good] = [path.join(strange, 'bun'), path.join(root, 'other bun')];
    mkdirSync(path.join(good, 'bin'), { recursive: true });
    for (const link of [stranger, path.join(good, 'bin', 'bun')]) symlinkSync(process.execPath, link);

    const { text } = sh({ PATH: '.:/usr/bin:/bin', BUN_INSTALL: good }, 'paths');
    rmSync(stranger);

    expect(text).not.toContain(stranger);
    expect(JSON.parse(text)).toMatchObject({ args: ['paths'] });
  });

  it('gives Bun none of the options that wait in the environment', () => {
    const mark = put(sources, 'before.ts', "console.log('code that runs before ours');");
    const waiting = { BUN_OPTIONS: `--preload=${mark}`, BUN_INSPECT_PRELOAD: mark, PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin` };

    expect(JSON.parse(sh(waiting, 'paths').text)).toMatchObject({ args: ['paths'] });
  });

  it.each(['why?', String.raw`a\b`])('says that Bun cannot start a file in a folder with the name %s', (name) => {
    const file = put(path.join(root, name, 'bin'), 'ask-marcel', launcherText('1.4.5'));
    const done = Bun.spawnSync(['/bin/sh', file, 'paths'], { env: { PATH: '/usr/bin:/bin', HOME: root }, stdout: 'pipe' });

    expect([done.exitCode, done.stdout.toString()]).toEqual([
      1,
      expect.stringMatching(/^Ask Marcel did not start: Bun cannot run a file in a folder with \? or \\ in its name\. .*\n$/),
    ]);
    expect(done.stdout.toString()).toContain(path.join(root, name, 'bin'));
  });

  it('says in one sentence that there is no Bun', () => {
    const text = launcherText('1.4.5').replaceAll(/ \/(?:opt|usr|home)\/[\w./]+\/bin\b/g, ' /none');
    const file = put(path.join(root, 'no bun'), 'ask-marcel', text);
    const done = Bun.spawnSync(['/bin/sh', file, 'paths'], { env: { PATH: '/usr/bin:/bin', HOME: root }, stdout: 'pipe' });

    expect([done.exitCode, done.stdout.toString()]).toEqual([
      1,
      expect.stringMatching(/^Ask Marcel did not start: this zip needs Bun 1\.4\.5 or newer, and there is no Bun on this computer\..*\n$/),
    ]);
  });
});

describe('the notices of the zip for Bun', () => {
  it('say that Bun is not in it, and of the parts of Bun they have only its own license', () => {
    const text = bunNoticesText(noticesFor('one 1.0.0'), noticesFor('Bun 1.4.5', 'WebKit'));

    expect(text).toContain('Bun is not in this package.');
    expect(text).toContain('Copyright one 1.0.0');
    expect(text).toContain('Copyright Bun 1.4.5');
    expect(text).not.toContain('WebKit');
  });
});
