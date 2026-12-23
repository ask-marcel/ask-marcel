import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { commandOf, createBunTools, ownProgramOf, packagedPathOf, toolVersionsOf } from './tools-bun.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-tools-'));
const bin = path.join(root, 'bin');
const exe = path.join(bin, 'ask-marcel.exe');
// The folder of the program on Linux and Mac: the program and the tools have no .exe.
const unixBin = path.join(root, 'unix-bin');
const unixProgram = path.join(unixBin, 'ask-marcel');
mkdirSync(bin);
mkdirSync(unixBin);
writeFileSync(path.join(unixBin, 'ask-marcel-office-read'), '');
writeFileSync(path.join(bin, 'ask-marcel-office-sync.exe'), '');
writeFileSync(path.join(bin, 'ask-marcel-office-read.exe'), '');
writeFileSync(path.join(bin, 'only-in-the-package-of-ask-marcel.exe'), '');
const VERSIONS = { 'ask-marcel-office-sync': { version: '0.1.1', commit: '22f6ee9' }, 'ask-marcel-office-read': { version: '1.0.0', commit: '30e518b' } };
writeFileSync(path.join(root, 'VERSION.json'), JSON.stringify({ name: 'ask-marcel', version: '0.1.0', tools: VERSIONS }));

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('finding the programs a run starts', () => {
  it('a tool in the folder of ask-marcel.exe comes before the PATH, a tool on the PATH is found there, and a name that is no program is not found', async () => {
    const tools = createBunTools({ ownProgram: exe, inside: [], versions: toolVersionsOf(JSON.stringify({ tools: VERSIONS })) });

    expect(await tools.find('ask-marcel-office-sync')).toEqual({
      ok: true,
      value: {
        tool: 'ask-marcel-office-sync',
        path: path.join(bin, 'ask-marcel-office-sync.exe'),
        place: 'package',
        version: '0.1.1 (22f6ee9)',
        command: [path.join(bin, 'ask-marcel-office-sync.exe')],
      },
    });
    expect(await tools.find('bun')).toEqual({
      ok: true,
      value: { tool: 'bun', path: String(Bun.which('bun')), place: 'path', version: 'unknown', command: [String(Bun.which('bun'))] },
    });
    expect(await tools.find('no-such-program-of-ask-marcel')).toEqual({ ok: true, value: undefined });
    expect(await tools.find('only-in-the-package-of-ask-marcel')).toEqual({
      ok: true,
      value: {
        tool: 'only-in-the-package-of-ask-marcel',
        path: path.join(bin, 'only-in-the-package-of-ask-marcel.exe'),
        place: 'package',
        version: 'unknown',
        command: [path.join(bin, 'only-in-the-package-of-ask-marcel.exe')],
      },
    });
    expect(await createBunTools({ ownProgram: undefined, inside: [], versions: {} }).find('only-in-the-package-of-ask-marcel')).toEqual({ ok: true, value: undefined });
  });

  it('a tool inside ask-marcel.exe comes before a file of the same name in its folder and before the PATH, and starts as ask-marcel.exe tool <name>', async () => {
    const tools = createBunTools({ ownProgram: exe, inside: ['ask-marcel-office-sync', 'ask-marcel-office-write'], versions: toolVersionsOf(JSON.stringify({ tools: VERSIONS })) });

    expect(await tools.find('ask-marcel-office-sync')).toEqual({
      ok: true,
      value: { tool: 'ask-marcel-office-sync', path: exe, place: 'package', version: '0.1.1 (22f6ee9)', command: [exe, 'tool', 'ask-marcel-office-sync'] },
    });
    expect(await tools.find('ask-marcel-office-write')).toEqual({
      ok: true,
      value: { tool: 'ask-marcel-office-write', path: exe, place: 'package', version: 'unknown', command: [exe, 'tool', 'ask-marcel-office-write'] },
    });
    expect(await tools.find('ask-marcel-office-read')).toEqual({
      ok: true,
      value: {
        tool: 'ask-marcel-office-read',
        path: path.join(bin, 'ask-marcel-office-read.exe'),
        place: 'package',
        version: '1.0.0 (30e518b)',
        command: [path.join(bin, 'ask-marcel-office-read.exe')],
      },
    });
    expect(commandOf({ ownProgram: exe, inside: ['ask-marcel-office-sync'] }, 'ask-marcel-office-sync')).toEqual([exe, 'tool', 'ask-marcel-office-sync']);
    expect(commandOf({ ownProgram: exe, inside: ['ask-marcel-office-sync'] }, 'ask-marcel-office-read')).toEqual([path.join(bin, 'ask-marcel-office-read.exe')]);
    expect(commandOf({ ownProgram: undefined, inside: [] }, 'ask-marcel-office-sync')).toEqual(['ask-marcel-office-sync']);
  });

  it('on Linux and Mac the program is ask-marcel with no .exe: it starts the tools inside it, and a tool in its folder has no .exe either', () => {
    expect(commandOf({ ownProgram: unixProgram, inside: ['ask-marcel-office-sync'] }, 'ask-marcel-office-sync')).toEqual([unixProgram, 'tool', 'ask-marcel-office-sync']);
    expect(commandOf({ ownProgram: unixProgram, inside: [] }, 'ask-marcel-office-read')).toEqual([path.join(unixBin, 'ask-marcel-office-read')]);
    expect(commandOf({ ownProgram: unixProgram, inside: [] }, 'ask-marcel-office-write')).toEqual(['ask-marcel-office-write']);
  });

  it('the program of the package is ask-marcel.exe, or ask-marcel on Linux and Mac; under bun there is none, and a tool with no version in VERSION.json gives unknown', () => {
    expect(ownProgramOf(exe)).toBe(exe);
    expect(ownProgramOf(path.join(bin, 'ASK-MARCEL.EXE'))).toBe(path.join(bin, 'ASK-MARCEL.EXE'));
    expect(ownProgramOf(unixProgram)).toBe(unixProgram);
    expect(ownProgramOf(path.join(bin, 'ask-marcel-old'))).toBeUndefined();
    expect(ownProgramOf(process.execPath)).toBeUndefined();
    expect(packagedPathOf(exe, 'ask-marcel-office-read')).toBe(path.join(bin, 'ask-marcel-office-read.exe'));
    expect(packagedPathOf(exe, 'ask-marcel-office-write')).toBeUndefined();
    expect(packagedPathOf(undefined, 'ask-marcel-office-sync')).toBeUndefined();
    expect(toolVersionsOf('not json')).toEqual({});
    expect(toolVersionsOf(JSON.stringify({ tools: { 'ask-marcel-office-sync': { commit: 'abc' }, other: 'x' } }))).toEqual({ 'ask-marcel-office-sync': 'unknown (abc)' });
  });
});
