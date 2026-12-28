import { afterAll, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { ProcessError, ProcessRun } from '../use-cases/ports/processes.ts';
import type { Scheduler } from '../use-cases/ports/scheduler.ts';
import { createLinuxScheduler, createMacScheduler } from './scheduler-unix.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-unix-scheduler-'));
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const COMMAND = ['/opt/ask marcel/ask-marcel', 'background-job'];
type System = { readonly scheduler: Scheduler; readonly asked: ReadonlyArray<string>; readonly folder: string; readonly waits: ReadonlyArray<number> };
type Answer = (words: string, before: ReadonlyArray<string>) => number | undefined;
// A computer that answers each command line with an exit code. Undefined: the program did not run.
const systemWith = (kind: 'linux' | 'mac', answer: Answer = () => 0, folder = mkdtempSync(path.join(root, 'user-'))): System => {
  const asked: string[] = [];
  const waits: number[] = [];
  const processes = {
    run: async (command: ReadonlyArray<string>): Promise<Result<ProcessRun, ProcessError>> => {
      const words = command.slice(1).join(' ');
      const exitCode = answer(words, asked);
      asked.push(words);
      return exitCode === undefined ? err({ kind: 'timed-out', message: 'late' }) : ok({ exitCode, output: '' });
    },
  };
  const wait = async (ms: number): Promise<void> => {
    waits.push(ms);
  };
  const scheduler = kind === 'linux' ? createLinuxScheduler({ processes, configFolder: folder }) : createMacScheduler({ processes, wait, userHome: folder, userId: 501 });
  return { scheduler, asked, folder, waits };
};

const unitOf = ({ folder }: System, end: string): string => path.join(folder, 'systemd', 'user', `ask-marcel-background.${end}`);

describe('the job in systemd of Linux', () => {
  it('is two files and a timer that is on, and all of it goes away', async () => {
    const linux = systemWith('linux');
    expect(await linux.scheduler.make(COMMAND)).toEqual(ok(true));
    expect(readFileSync(unitOf(linux, 'service'), 'utf8')).toContain('ExecStart="/opt/ask marcel/ask-marcel" "background-job"');
    expect(readFileSync(unitOf(linux, 'timer'), 'utf8')).toContain('Persistent=true');
    expect(await linux.scheduler.isThere()).toBe(true);
    await linux.scheduler.startNow();
    expect(await linux.scheduler.remove()).toEqual(ok(true));

    expect([existsSync(unitOf(linux, 'service')), existsSync(unitOf(linux, 'timer'))]).toEqual([false, false]);
    expect(linux.asked).toEqual([
      '--user daemon-reload',
      '--user enable --now ask-marcel-background.timer',
      '--user is-active --quiet ask-marcel-background.timer',
      '--user start --no-block ask-marcel-background.service',
      '--user disable --now ask-marcel-background.timer',
      '--user daemon-reload',
    ]);
  });

  it('a Linux with no systemd, a timer that is refused and a folder that cannot be made are refusals', async () => {
    const without = await systemWith('linux', () => {}).scheduler.make(COMMAND);
    expect(without).toEqual(err({ kind: 'not-allowed', message: 'systemd did not take the job (exit code -1)' }));
    const forbidden = systemWith('linux', (words) => (words.includes('enable') ? 1 : 0));
    expect(await forbidden.scheduler.make(COMMAND)).toMatchObject({ error: { message: 'systemd did not take the job (exit code 1)' } });
    const quoted = systemWith('linux');
    expect(await quoted.scheduler.make(["/opt/ada's/ask-marcel"])).toMatchObject({ error: { message: expect.stringContaining('a quote or a backslash') } });
    expect(quoted.asked).toEqual([]);
    const taken = path.join(root, 'a-file');
    writeFileSync(taken, '');
    expect(await systemWith('linux', () => 0, taken).scheduler.make(COMMAND)).toMatchObject({ error: { kind: 'not-allowed' } });
  });

  it('a timer whose file a person deleted is stopped too, and with no timer there is nothing to do', async () => {
    const lost = systemWith('linux');
    expect(await lost.scheduler.remove()).toEqual(ok(true));
    expect(lost.asked).toEqual(['--user is-active --quiet ask-marcel-background.timer', '--user stop ask-marcel-background.timer', '--user daemon-reload']);
    const none = systemWith('linux', () => 3);
    expect(await none.scheduler.remove()).toEqual(ok(true));
    expect(none.asked).toHaveLength(1);
  });

  it('a timer that is gone counts as removed, and one that still runs keeps its files for the next try', async () => {
    const stays = systemWith('linux', (words) => (words.includes('disable') ? 1 : 0));
    await stays.scheduler.make(COMMAND);
    expect(await stays.scheduler.remove()).toMatchObject({ error: { message: 'systemd did not delete the job (exit code 1)' } });
    expect(existsSync(unitOf(stays, 'timer'))).toBe(true);
    const gone = systemWith('linux', (words) => (words.includes('disable') || words.includes('is-active') ? 1 : 0));
    await gone.scheduler.make(COMMAND);
    // The link that `enable` made: without its timer, systemd would name it at each sign-in.
    const link = path.join(gone.folder, 'systemd', 'user', 'timers.target.wants', 'ask-marcel-background.timer');
    mkdirSync(path.dirname(link));
    writeFileSync(link, '');
    expect(await gone.scheduler.remove()).toEqual(ok(true));
    expect(existsSync(link)).toBe(false);
    expect(existsSync(unitOf(gone, 'timer'))).toBe(false);
  });
});

const [JOB, LOAD] = ['gui/501/com.ask-marcel.background', 'bootstrap gui/501'];
const agentOf = ({ folder }: System): string => path.join(folder, 'Library', 'LaunchAgents', 'com.ask-marcel.background.plist');
// A launchd that knows if the job is loaded.
const launchd: Answer = (words, before) => {
  const last = before.findLast((line) => line.startsWith('boot'));
  return words.startsWith('print') && last?.startsWith('bootstrap') !== true ? 113 : 0;
};

describe('the job in launchd of Mac', () => {
  it('is one file that is loaded, stays when it is the same, and is loaded again for another program', async () => {
    const mac = systemWith('mac', launchd);
    const load = `${LOAD} ${agentOf(mac)}`;
    expect(await mac.scheduler.isThere()).toBe(false);
    expect(await mac.scheduler.make(COMMAND)).toEqual(ok(true));
    expect(readFileSync(agentOf(mac), 'utf8')).toContain('<string>/opt/ask marcel/ask-marcel</string><string>background-job</string>');
    expect(mac.asked).toEqual([`print ${JOB}`, `print ${JOB}`, load]);
    await mac.scheduler.make(COMMAND);
    expect(mac.asked.slice(3)).toEqual([`print ${JOB}`]);
    await mac.scheduler.make(['/opt/new/ask-marcel', 'background-job']);
    expect(mac.asked.slice(4)).toEqual([`print ${JOB}`, `bootout ${JOB}`, `print ${JOB}`, load]);
    await mac.scheduler.startNow();
    expect(mac.asked.at(-1)).toBe(`kickstart ${JOB}`);
    expect(await mac.scheduler.remove()).toEqual(ok(true));
    expect([existsSync(agentOf(mac)), await mac.scheduler.isThere()]).toEqual([false, false]);
  });

  it('waits while launchd ends the old job, and leaves no file after a refusal', async () => {
    const busy = systemWith('mac', (words, before) => {
      if (words.startsWith('print')) return 113;
      return before.filter((line) => line.startsWith(LOAD)).length < 2 ? 37 : 0;
    });
    expect(await busy.scheduler.make(COMMAND)).toEqual(ok(true));
    expect(busy.waits).toEqual([500, 500]);
    const never = systemWith('mac', (words) => (words.startsWith('bootstrap') ? 5 : 113));
    expect(await never.scheduler.make(COMMAND)).toMatchObject({ error: { message: 'launchd did not take the job (exit code 5)' } });
    expect([never.waits.length, existsSync(agentOf(never))]).toEqual([9, false]);
  });

  it('a job that is not loaded counts as removed, and one that stays does not', async () => {
    expect(await systemWith('mac', () => 3).scheduler.remove()).toEqual(ok(true));
    const stays = systemWith('mac', (words) => (words.startsWith('bootout') ? 1 : 0));
    expect(await stays.scheduler.remove()).toMatchObject({ error: { message: 'launchd did not delete the job' } });
    expect(stays.waits).toHaveLength(49);
  });

  it('waits for the end of an update that runs, also when launchd says that the end is still going on', async () => {
    const slow = systemWith('mac', (words, before) => {
      if (words.startsWith('bootout')) return 36;
      return before.filter((line) => line.startsWith('print')).length < 30 ? 0 : 113;
    });
    expect(await slow.scheduler.remove()).toEqual(ok(true));
    expect(slow.waits).toHaveLength(30);
  });

  it('a new program never has its file beside the old job: a stop or a refusal there is repaired by the next try', async () => {
    const seen: string[] = [];
    const mac: System = systemWith('mac', (words, before) => {
      if (words.startsWith('bootout')) seen.push(readFileSync(agentOf(mac), 'utf8'));
      const ends = before.filter((line) => line.startsWith('bootout')).length;
      // The old job does not end at the first try.
      return words.startsWith('print') && ends > 1 ? 113 : 0;
    });
    mkdirSync(path.dirname(agentOf(mac)), { recursive: true });
    writeFileSync(agentOf(mac), 'the old program');

    expect(await mac.scheduler.make(COMMAND)).toMatchObject({ error: { message: 'launchd did not end the old job' } });
    expect(readFileSync(agentOf(mac), 'utf8')).toBe('the old program');
    expect(await mac.scheduler.make(COMMAND)).toEqual(ok(true));
    expect(seen).toEqual(['the old program', 'the old program']);
    expect(readFileSync(agentOf(mac), 'utf8')).toContain('/opt/ask marcel/ask-marcel');
  });
});
