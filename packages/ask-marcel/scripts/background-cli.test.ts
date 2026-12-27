import { afterAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
const start = async (workspace: string, ...args: ReadonlyArray<string>): Promise<Printed> => {
  const child = Bun.spawn([process.execPath, MAIN, ...args, '--workspace', workspace], { env: ENV, stdin: 'ignore', stdout: 'pipe', stderr: 'ignore' });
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
