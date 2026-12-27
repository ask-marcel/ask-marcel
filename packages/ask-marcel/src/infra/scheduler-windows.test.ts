import { afterAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ok } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { Scheduler } from '../use-cases/ports/scheduler.ts';
import { createWindowsScheduler } from './scheduler-windows.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-scheduler-'));
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const ID = 'S-1-5-21-1-2-3-1001';
const NAME = `Ask Marcel background update ${ID}`;
const EXE = String.raw`C:\Tools & More\bin\ask-marcel.exe`;

type Windows = { readonly scheduler: Scheduler; readonly asked: ReadonlyArray<ReadonlyArray<string>>; readonly xml: () => string; readonly file: string };
// A Windows that answers each program with an exit code, and keeps the file that `schtasks` was given.
const windowsWith = (
  codes: Readonly<Record<string, number>> = {},
  who = `"NORTH\\ada","${ID}"\r\n`,
  folder = path.join(mkdtempSync(path.join(root, 'user-')), 'ask-marcel')
): Windows => {
  const asked: ReadonlyArray<string>[] = [];
  const given = { xml: '' };
  const file = path.join(folder, 'background-job.xml');
  const scheduler = createWindowsScheduler({
    processes: {
      run: async (command) => {
        const [program = '', word = ''] = command;
        asked.push([program.split('\\').at(-1) ?? '', ...command.slice(1)]);
        if (program.endsWith('whoami.exe')) return ok({ exitCode: 0, output: who });
        if (word === '/Create') given.xml = readFileSync(file).toString('utf16le');
        return ok({ exitCode: codes[word] ?? 0, output: 'words in any language' });
      },
    },
    clock: createClockFake('2026-12-07T09:00:00.000Z', 0),
    folder,
    systemRoot: String.raw`C:\Windows`,
  });
  return { scheduler, asked, xml: () => given.xml, file };
};
const tasks = ({ asked }: Windows): ReadonlyArray<ReadonlyArray<string>> => asked.filter(([program]) => program === 'schtasks.exe').map(([, ...words]) => words);

describe('the job in the task scheduler of Windows', () => {
  it('is made for the own user with no admin rights, with no window, and its file goes away', async () => {
    const windows = windowsWith();
    expect(await windows.scheduler.make([EXE, 'background-job'])).toEqual(ok(true));

    expect(tasks(windows)).toEqual([['/Create', '/F', '/TN', NAME, '/XML', windows.file]]);
    const xml = windows.xml();
    expect(xml).toStartWith('\u{FEFF}<?xml version="1.0" encoding="UTF-16"?>');
    expect(xml).toContain(`<UserId>${ID}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel>`);
    expect(xml).toContain(String.raw`<Command>C:\Windows\System32\conhost.exe</Command>`);
    expect(xml).toContain(String.raw`<Arguments>--headless &quot;C:\Tools &amp; More\bin\ask-marcel.exe&quot; background-job</Arguments>`);
    for (const one of ['<Interval>PT30M</Interval>', '<StartWhenAvailable>true<', '<DisallowStartIfOnBatteries>false<', '>IgnoreNew<']) expect(xml).toContain(one);
    const at = /<StartBoundary>(.*)<\/StartBoundary>/.exec(xml)?.[1] ?? '';
    expect(at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
    // A time with no zone is a local one, also for this test.
    expect(new Date(at).toISOString()).toBe('2026-12-07T09:01:00.000Z');
    expect(existsSync(windows.file)).toBe(false);
  });

  it('a company that forbids it, a user that Windows does not name, and a folder that cannot be made are refusals', async () => {
    const forbidden = await windowsWith({ '/Create': 1 }).scheduler.make([EXE]);
    expect(forbidden).toMatchObject({ ok: false, error: { kind: 'not-allowed', message: 'the task scheduler of Windows did not take the job (exit code 1)' } });
    const nobody = windowsWith({}, 'nothing');
    expect(await nobody.scheduler.make([EXE])).toMatchObject({ error: { message: 'Windows did not say who the user is' } });
    expect(await nobody.scheduler.remove()).toMatchObject({ error: { message: 'Windows did not say who the user is' } });
    expect(await nobody.scheduler.isThere()).toBe(false);
    await nobody.scheduler.startNow();
    expect(tasks(nobody)).toEqual([]);
    const taken = path.join(root, 'a-file');
    writeFileSync(taken, '');
    expect(await windowsWith({}, undefined, path.join(taken, 'in')).scheduler.make([EXE])).toMatchObject({ error: { kind: 'not-allowed' } });
  });

  it('is removed, started once and looked for by its name; one that is not there is removed too', async () => {
    const windows = windowsWith();
    expect(await windows.scheduler.isThere()).toBe(true);
    await windows.scheduler.startNow();
    expect(await windows.scheduler.remove()).toEqual(ok(true));
    expect(tasks(windows)).toEqual([
      ['/Query', '/TN', NAME],
      ['/Run', '/TN', NAME],
      ['/Delete', '/F', '/TN', NAME],
    ]);
    expect(await windowsWith({ '/Delete': 1, '/Query': 1 }).scheduler.remove()).toEqual(ok(true));
    expect(await windowsWith({ '/Delete': 5 }).scheduler.remove()).toMatchObject({ error: { message: 'the task scheduler of Windows did not delete the job (exit code 5)' } });
    expect(await windowsWith({ '/Query': 1 }).scheduler.isThere()).toBe(false);
  });
});
