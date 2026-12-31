import { afterEach, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { renderUpdateLine } from '../presenter/render-update.ts';
import { installFetchMock } from '../test-helpers/fetch-mock.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { parseOptions } from './options.ts';
import type { Updates } from './updates.ts';
import { updatesFor, userFolderOf } from './updates.ts';

const BASE = process.platform === 'win32' ? 'LOCALAPPDATA' : 'HOME';
const before = process.env[BASE];
const undo: Array<() => void> = [];
afterEach(() => {
  for (const step of undo.splice(0)) step();
  if (before === undefined) delete process.env[BASE];
  else process.env[BASE] = before;
});

const newUser = (): { readonly updates: Updates; readonly folder: string } => {
  const base = mkdtempSync(path.join(tmpdir(), 'ask-marcel-line-'));
  process.env[BASE] = base;
  const mock = installFetchMock([{ match: () => true, respond: () => new Response('{"format":1,"version":"test-3"}') }]);
  undo.push(mock.restore, () => {
    rmSync(base, { recursive: true, force: true });
  });
  const processes = createProcessesFake({}, { running: [process.ppid] });
  return { updates: updatesFor({ processes, self: ['ask-marcel'], isPackage: true, release: 'test-2' }), folder: userFolderOf(process.platform, process.env) ?? '' };
};

it('the line of a scheduled run, on a real disk: one time, and no lock stays', async () => {
  const { updates, folder } = newUser();
  const { line } = await updates.line();
  expect(line).toStartWith('A new version of Ask Marcel is ready: test-3.');
  expect(await updates.line()).toEqual({ line: null });
  expect(readdirSync(folder)).toEqual(['update.json']);
  expect(JSON.parse(readFileSync(`${folder}/update.json`, 'utf8'))).toMatchObject({ named: 'test-3', told: null });
});

it('waits only a moment for another start that has the lock', async () => {
  const { updates, folder } = newUser();
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}/update.lock`, JSON.stringify({ pid: process.ppid, at: new Date().toISOString() }));
  const start = performance.now();
  expect(await updates.line()).toEqual({ line: null });
  expect(performance.now() - start).toBeLessThan(4000);
});

it('on a computer that names no folder for the user, there is no line', async () => {
  newUser();
  delete process.env[BASE];
  const updates = updatesFor({ processes: createProcessesFake(), self: ['ask-marcel'], isPackage: true, release: 'test-2' });
  expect(await updates.line()).toEqual({ line: null });
});

it('the command line takes it, alone', () => {
  expect(parseOptions(['update', '--line'], 'C:/here')).toEqual({ ok: true, value: { command: 'update', act: { kind: 'line' } } });
  expect(parseOptions(['update', '--line', '--off'], 'C:/here').ok).toBe(false);
  expect(JSON.parse(renderUpdateLine({ line: null }))).toEqual({ line: null });
});
