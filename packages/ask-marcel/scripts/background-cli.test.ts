import { afterAll, describe, expect, it } from 'bun:test';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { jsonFieldsOf } from '../src/domain/utilities/json-fields.ts';

// The program itself: src/main.ts gives the background update its lock, its log and its collect, and lets a plan wait for it. With no
// PATH and an empty home, no tool of Microsoft 365 starts, so each update fails here.
const MAIN = path.join(import.meta.dir, '..', 'src', 'main.ts');
const TEST_LIMIT = 60_000;
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-background-cli-'));
const OTHERS = Object.entries(process.env).filter(([name]) => !['PATH', 'HOME', 'USERPROFILE'].includes(name.toUpperCase()));
const ENV = { ...Object.fromEntries(OTHERS), PATH: '', HOME: root, USERPROFILE: root };

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

type Printed = { readonly exitCode: number; readonly fields: Readonly<Record<string, unknown>> };
type Place = string | { readonly workspace: string; readonly path: string };
const start = async (place: Place, ...args: ReadonlyArray<string>): Promise<Printed> => {
  const { workspace, path: tools } = typeof place === 'string' ? { workspace: place, path: '' } : place;
  const child = Bun.spawn([process.execPath, MAIN, ...args, '--workspace', workspace], { env: { ...ENV, PATH: tools }, stdin: 'ignore', stdout: 'pipe', stderr: 'ignore' });
  const out = await new Response(child.stdout).text();
  return { exitCode: await child.exited, fields: jsonFieldsOf(out) };
};
const newWorkspace = (): string => mkdtempSync(path.join(root, 'work-'));
const ON = ['background', 'on', '--days', 'mon-sun', '--from', '00:00', '--to', '23:59'];

describe('the background command of the program', () => {
  it(
    'writes nothing before the yes, and after it keeps a log of its own, with no plan and no collect file',
    async () => {
      const workspace = newWorkspace();
      const home = path.join(workspace, '.marcel');
      const off = await start(workspace, 'background', '--tick');
      expect([off, existsSync(home)]).toEqual([{ exitCode: 0, fields: { result: 'off' } }, false]);

      const on = await start(workspace, ...ON);
      expect(on).toMatchObject({ exitCode: 0, fields: { state: 'waiting', hours: { from: '00:00', to: '23:59' } } });
      const tick = await start(workspace, 'background', '--tick');
      expect(tick).toMatchObject({ exitCode: 1, fields: { result: 'failed' } });
      const log = readFileSync(path.join(home, 'background-log.json'), 'utf8');
      expect(jsonFieldsOf(log)).toMatchObject({ lastGood: null, runs: [{ result: 'failed', cause: 'other' }] });
      expect(['background.lock', 'open-plan.json', 'collect-last.json'].filter((name) => existsSync(path.join(home, name)))).toEqual([]);

      const paused = await start(workspace, 'background', 'pause', '--until', '9999-12-31');
      expect(paused.fields).toMatchObject({ state: 'paused', pausedUntil: '9999-12-31' });
    },
    TEST_LIMIT
  );

  it(
    'makes no job from the source code, and says so: a developer gets no job on code that changes',
    async () => {
      const workspace = newWorkspace();
      const status = await start(workspace, ...ON);
      expect(status.fields).toMatchObject({ state: 'waiting', job: 'not-possible' });
      const child = Bun.spawn([process.execPath, MAIN, 'background-job'], { env: ENV, stdin: 'ignore', stdout: 'pipe', stderr: 'ignore' });
      const out = await new Response(child.stdout).text();
      expect([await child.exited, out]).toEqual([1, 'failed at background-job: this computer cannot have a job of Ask Marcel yet\n']);
    },
    TEST_LIMIT
  );

  // The stand-in of the sync tool is a shell script.
  it.skipIf(process.platform === 'win32')(
    'a source that fails brings no complete update in the background, and brings one in a collect',
    async () => {
      const workspace = newWorkspace();
      const [store, tools] = [path.join(workspace, '.marcel', 'store'), path.join(workspace, 'tools')];
      const at = new Date(Date.now() - 1_800_000).toISOString();
      const runFolder = path.join(store, '_runs', at.replaceAll(':', '-'));
      for (const folder of [tools, runFolder, path.join(store, 'Mailbox', '_meta')]) mkdirSync(folder, { recursive: true });
      const calls = path.join(workspace, 'calls.txt');
      const tool = path.join(tools, 'ask-marcel-office-sync');
      writeFileSync(tool, `#!/bin/sh\necho "$*" >> '${calls}'\n`);
      chmodSync(tool, 0o755);
      writeFileSync(path.join(store, 'Mailbox', '_meta', 'messages.jsonl'), '');
      writeFileSync(path.join(store, '.last-update.json'), JSON.stringify({ at, last_run: at }));
      const failed = { version: 1, source_kind: 'chats', source: 'Chats', list: 'failed', item: 'Chats', message: 'failed at listChats: HTTP 503' };
      writeFileSync(path.join(runFolder, 'problems.jsonl'), `${JSON.stringify(failed)}\n`);
      const updatesAfter = async (...args: ReadonlyArray<string>): Promise<ReadonlyArray<string>> => {
        writeFileSync(calls, '');
        await start({ workspace, path: tools }, ...args);
        const lines = readFileSync(calls, 'utf8').split('\n');
        return lines.filter((line) => line.startsWith('update ')).map((line) => (line.includes('--only') ? 'small' : 'complete'));
      };

      await start(workspace, ...ON);
      expect(await updatesAfter('background', '--tick')).toEqual(['small']);
      expect(await updatesAfter('collect')).toEqual(['complete']);
    },
    TEST_LIMIT
  );

  it(
    'a collect waits while the background update works, and says first that a plan is open',
    async () => {
      const workspace = newWorkspace();
      const home = path.join(workspace, '.marcel');
      mkdirSync(home);
      const lock = path.join(home, 'background.lock');
      writeFileSync(lock, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
      const ended: string[] = [];
      const collect = async (): Promise<Printed> => {
        const printed = await start(workspace, 'collect');
        ended.push('collect');
        return printed;
      };
      const collected = collect();
      while (!existsSync(path.join(home, 'open-plan.json'))) await Bun.sleep(20);
      await Bun.sleep(300);
      ended.push('background update');
      rmSync(lock);

      expect(await collected).toMatchObject({ fields: { storeBusy: false } });
      expect(ended).toEqual(['background update', 'collect']);
    },
    TEST_LIMIT
  );
});
