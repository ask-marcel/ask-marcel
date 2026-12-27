import { afterAll, afterEach, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FetchMock } from '../test-helpers/fetch-mock.ts';
import { installFetchMock } from '../test-helpers/fetch-mock.ts';
import type { ProcessesFake } from '../test-helpers/processes-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { Updates } from './updates.ts';
import { mayAskOf, updatesFor, userFolderOf } from './updates.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-updates-'));
const BASE = process.platform === 'win32' ? 'LOCALAPPDATA' : 'HOME';
const before = process.env[BASE];
const mocks: FetchMock[] = [];

afterEach(() => {
  for (const mock of mocks.splice(0)) mock.restore();
  if (before === undefined) delete process.env[BASE];
  else process.env[BASE] = before;
});
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

// A new user, and a GitHub that has test-3.
const newUser = (isPackage: boolean): { readonly updates: Updates; readonly processes: ProcessesFake; readonly mock: FetchMock; readonly folder: string } => {
  const base = mkdtempSync(path.join(root, 'user-'));
  process.env[BASE] = base;
  const mock = installFetchMock([{ match: () => true, respond: () => new Response('{"format":1,"version":"test-3"}') }]);
  mocks.push(mock);
  const processes = createProcessesFake();
  const updates = updatesFor({ processes, self: ['ask-marcel'], isPackage, release: 'test-2' });
  return { updates, processes, mock, folder: userFolderOf(process.platform, process.env) ?? '' };
};

describe('the parts of the update notice together, on a real disk', () => {
  it('a new user: the check makes the folder, keeps the version, and leaves no lock', async () => {
    const { updates, mock, folder } = newUser(true);
    expect(await updates.look()).toEqual({ notice: null, isDue: true });

    expect(await updates.run({ kind: 'check' })).toMatchObject({ ok: true, value: { installed: 'test-2', newest: 'test-3', isNewer: true } });
    expect(await updates.look()).toMatchObject({ notice: 'test-3', isDue: false });
    expect(readdirSync(folder)).toEqual(['update.json']);
    expect(JSON.parse(readFileSync(`${folder}/update.json`, 'utf8'))).toMatchObject({ checks: 'on', newest: 'test-3', told: null });
    expect(await updates.run({ kind: 'tell' })).toMatchObject({ value: { isNewer: true } });
    expect(await updates.look()).toMatchObject({ notice: null, isDue: false });
    expect(mock.calls).toHaveLength(1);
  });

  it('the answers of the owner stay for the next start', async () => {
    const { updates, folder } = newUser(true);
    mkdirSync(folder, { recursive: true });
    await updates.run({ kind: 'skip', release: 'test-3' as never });
    await updates.run({ kind: 'off' });

    expect(JSON.parse(readFileSync(`${folder}/update.json`, 'utf8'))).toMatchObject({ checks: 'off', skipped: 'test-3' });
    expect(await updates.run({ kind: 'on' })).toMatchObject({ value: { checks: 'on' } });
  });

  it('the check starts as a program of its own, not in the folder of the skill or of the work', () => {
    const { updates, processes, folder } = newUser(true);
    updates.start();

    expect(processes.detached).toEqual([{ command: ['ask-marcel', 'update', '--check'], cwd: path.parse(folder).root }]);
  });

  it('from the source code, nothing asks GitHub', async () => {
    const { updates, mock } = newUser(false);

    expect(await updates.look()).toEqual({ notice: null, isDue: false });
    expect(await updates.run({ kind: 'tell' })).toMatchObject({ ok: true, value: { newest: null, checks: 'off' } });
    expect(mock.calls).toEqual([]);
  });

  it('with no folder for the user, `paths` has no news and an answer is refused with the reason', async () => {
    process.env[BASE] = '';
    const updates = updatesFor({ processes: createProcessesFake(), self: ['ask-marcel'], isPackage: true, release: 'test-2' });
    updates.start();

    expect(await updates.look()).toEqual({ notice: null, isDue: false });
    expect(await updates.run({ kind: 'off' })).toMatchObject({ ok: false, error: { cause: 'no-folder' } });
  });
});

describe('where the answers are, and who may ask', () => {
  it('the folder of the user on each system', () => {
    expect(userFolderOf('win32', { LOCALAPPDATA: String.raw`C:\Users\robin\AppData\Local`, HOME: '/other' })).toBe('C:/Users/robin/AppData/Local/ask-marcel');
    expect(userFolderOf('darwin', { HOME: '/Users/robin' })).toBe('/Users/robin/.local/share/ask-marcel');
    expect([userFolderOf('win32', { HOME: '/home/robin' }), userFolderOf('linux', {}), userFolderOf('linux', { HOME: '' })]).toEqual([undefined, undefined, undefined]);
  });

  it('only the program of the package, and not when the computer says "off"', () => {
    expect([mayAskOf(true, {}), mayAskOf(true, { ASKMARCEL_UPDATE_CHECK: 'on' })]).toEqual([true, true]);
    expect([mayAskOf(false, {}), mayAskOf(true, { ASKMARCEL_UPDATE_CHECK: 'off' })]).toEqual([false, false]);
  });
});
