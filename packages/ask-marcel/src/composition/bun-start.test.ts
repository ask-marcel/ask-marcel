import { afterAll, afterEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { BunRuntime } from './bun-start.ts';
import { bunFormNow, startBun, wholePlaces } from './bun-start.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-bun-start-'));
const [bin, versions, links] = [path.join(root, 'a b', 'bin'), path.join(root, 'versions'), path.join(root, 'links')];
for (const folder of [bin, versions]) mkdirSync(folder, { recursive: true });
for (const name of ['bunfig.toml', 'tsconfig.json', 'other.toml']) writeFileSync(path.join(bin, name), '');
writeFileSync(path.join(versions, 'bun'), '');
symlinkSync(versions, links, 'junction');

afterEach(() => Reflect.deleteProperty(globalThis, 'askMarcelBun'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const [config, tsconfig, start] = [`--config=${path.join(bin, 'bunfig.toml')}`, `--tsconfig-override=${path.join(bin, 'tsconfig.json')}`, path.join(bin, 'ask-marcel.js')];
const GOOD: BunRuntime = { version: '1.4.5', execPath: path.join(versions, 'bun'), options: [config, tsconfig], platform: 'linux', onPath: undefined };
const started = (runtime: Partial<BunRuntime>): ReturnType<typeof startBun> => startBun({ ...GOOD, ...runtime }, bin, '1.4.5');
const programOf = (onPath: string): unknown => {
  const answer = started({ onPath });
  return 'form' in answer ? answer.form.command[0] : answer.problem;
};

describe('the start of the package for Bun', () => {
  it('gives the words that start it again: Bun with its full path, the settings files and the start file', () => {
    const command = [GOOD.execPath, config, tsconfig, start];

    expect(started({})).toEqual({ form: { folder: bin, command, person: [path.join(bin, 'ask-marcel')] } });
    expect(started({ platform: 'win32' })).toEqual({ form: { folder: bin, command, person: command } });
  });

  it('takes the link of the PATH when it leads to the Bun that runs, since the folder of one version goes away', () => {
    expect(programOf(path.join(links, 'bun'))).toBe(path.join(links, 'bun'));
    expect(programOf(path.join(bin, 'other.toml'))).toBe(GOOD.execPath);
    expect(programOf('bun')).toBe(GOOD.execPath);
  });

  it('takes no link that depends on the folder where it starts, also when it leads to the right Bun', () => {
    const before = process.cwd();
    process.chdir(root);
    const program = programOf(path.join('links', 'bun'));
    process.chdir(before);

    expect(program).toBe(GOOD.execPath);
    expect(wholePlaces(['.', links, '', 'bin', bin].join(path.delimiter))).toBe([links, bin].join(path.delimiter));
    expect(wholePlaces()).toBe('');
  });

  it('stops when a settings file of ours is not the one that Bun took, and gives the line to use', () => {
    const lines = [[], [config], [tsconfig], [config, tsconfig, `--config=${path.join(bin, 'other.toml')}`]].map((options) => started({ options }));

    for (const answer of lines) expect(answer).toEqual({ problem: expect.stringContaining(`then the command: "${path.join(bin, 'ask-marcel')}"`) });
    expect(started({ options: [], platform: 'win32' })).toEqual({ problem: expect.stringContaining(`& "${GOOD.execPath}" "${config}" "${tsconfig}" "${start}"`) });
    expect(started({ options: ['--config=x', config, tsconfig] })).toHaveProperty('form');
  });

  it('is there for the rest of the program only after such a start', () => {
    expect(bunFormNow()).toBeUndefined();
    const form = { folder: bin, command: [], person: [] };
    Object.assign(globalThis, { askMarcelBun: form });
    expect(bunFormNow()).toBe(form);
  });
});
