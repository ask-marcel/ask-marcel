import { describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { hostname, tmpdir } from 'node:os';
import path from 'node:path';
import { isOtherProcess } from '../domain/process-start.ts';
import { askSystem, placeHere, startOfProcess } from './process-start.ts';

const answering = (text: string | undefined): { readonly asked: string[][]; readonly ask: typeof askSystem } => {
  const asked: string[][] = [];
  return {
    asked,
    ask: async (command) => {
      asked.push([...command]);
      return text;
    },
  };
};
const NOBODY = 2_147_483_000;
const stepsOf = (ms: number): string => String(Math.round(ms + 11_644_473_600_000) * 10_000);
// `Thu, 24 Dec 2026 01:10:00 GMT` as `ps` prints it.
const psOf = (ms: number): string => new Date(ms).toUTCString().replace(/^(\w+), (\d+) (\w+) (\d+) (\S+) GMT$/, '$1 $3 $2 $5 $4');

describe('the start of a process', () => {
  it('on this computer, a process is the same one at each question, and one that started later is another one', async () => {
    const child = Bun.spawn([process.execPath, '-e', 'await Bun.sleep(20000)'], { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' });
    const [own, same, other] = [await startOfProcess(process.pid), await startOfProcess(process.pid), await startOfProcess(child.pid)];
    child.kill();

    expect(own?.where).toBe(same?.where ?? 'none');
    expect(own?.where).not.toContain(hostname());
    expect(isOtherProcess(own, same)).toBe(false);
    expect(other?.process).toBeString();
    expect(other?.process).not.toBe(own?.process);
    expect(await startOfProcess(NOBODY)).toBeUndefined();
  }, 30_000);

  it.skipIf(process.platform !== 'linux')('Linux gives it also for a program with a space and a bracket in its name', async () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'contoso-start-'));
    const program = path.join(folder, 'a) b (c');
    symlinkSync(process.execPath, program);
    const child = Bun.spawn([program, '-e', 'await Bun.sleep(20000)'], { stdin: 'ignore', stdout: 'ignore', stderr: 'ignore' });
    // The process has the name only after its program is loaded.
    const stat = (): string => readFileSync(`/proc/${child.pid}/stat`, 'utf8');
    for (let waited = 0; waited < 200 && !stat().includes('(a) b (c)'); waited += 1) await Bun.sleep(10);
    const start = await startOfProcess(child.pid, 'linux');
    const named = stat();
    const fields = named.split(') ').at(-1)?.split(' ') ?? [];
    child.kill();
    rmSync(folder, { recursive: true, force: true });

    expect(start?.where.endsWith(` ${readlinkSync('/proc/self/ns/pid')}`)).toBe(true);
    expect(named).toContain('(a) b (c)');
    expect(start?.process.split(' ').at(-1)).toBe(fields[19]);
  });

  it('the place of this program is the one in its own mark, also on a computer with no id', async () => {
    const own = await startOfProcess(process.pid);
    expect(await placeHere()).toBe(own?.where ?? 'none');
    expect(await placeHere('win32')).toMatch(/^[\da-f]{16}$/);
  });

  it.skipIf(process.platform !== 'linux')('Linux with no id of the computer, as in many containers, takes the start of the computer for its place', async () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'contoso-machine-'));
    const file = path.join(folder, 'machine-id');
    const none = await placeHere('linux', file);
    writeFileSync(file, '\n');
    const empty = await placeHere('linux', file);
    writeFileSync(file, 'a1\n');
    const named = await placeHere('linux', file);
    rmSync(folder, { recursive: true, force: true });

    const boot = readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim();
    const short = new Bun.CryptoHasher('sha256').update(boot).digest('hex').slice(0, 16);
    expect([none, empty]).toEqual([`${short} ${readlinkSync('/proc/self/ns/pid')}`, none]);
    expect(named).not.toBe(none);
  });

  it('Windows gives it in steps from the year 1601, with the one of this process', async () => {
    const { asked, ask } = answering(`12 133485408000000000\r\n${process.pid} ${stepsOf(performance.timeOrigin)}`);

    const start = await startOfProcess(12, 'win32', ask);
    expect(start?.process).toBe('2024-01-01T00:00:00.000Z');
    const script = `Get-Process -Id 12,${process.pid} -ErrorAction Stop | ForEach-Object { $_.Id.ToString() + ' ' + $_.StartTime.ToFileTimeUtc() }`;
    expect(asked).toStrictEqual([['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', script]]);
  });

  it('macOS gives it as a line of ps, in UTC, also on a computer in another zone', async () => {
    const { asked, ask } = answering(`   12 Tue Dec 23 09:05:07 2025\n${process.pid} ${psOf(performance.timeOrigin)}  `);
    const zone = process.env['TZ'];
    process.env['TZ'] = 'Asia/Tokyo';
    const start = await startOfProcess(12, 'darwin', ask);
    if (zone === undefined) delete process.env['TZ'];
    else process.env['TZ'] = zone;

    expect(start?.process).toBe('2025-12-23T09:05:07.000Z');
    expect(asked).toStrictEqual([['ps', '-o', 'pid=,lstart=', '-p', `12,${process.pid}`]]);
  });

  it('is not known when the same answer is wrong about this process, or gives a start that is still to come', async () => {
    const [old, own] = ['12 Tue Dec 23 09:05:07 2025', performance.timeOrigin];
    const answers = [
      old,
      `${old}\n${process.pid} ${psOf(own + 3_600_000)}`,
      `${old}\n${process.pid} ${psOf(own - 3_600_000)}`,
      `12 ${psOf(own + 3_600_000)}\n${process.pid} ${psOf(own)}`,
    ];

    for (const text of answers) expect(await startOfProcess(12, 'darwin', answering(text).ask)).toBeUndefined();
  });

  it('is not known when the system gives no answer, or one that is no time', async () => {
    const own = { win32: stepsOf(performance.timeOrigin), darwin: psOf(performance.timeOrigin) };
    for (const [platform, start] of Object.entries(own))
      for (const text of [undefined, '', 'access denied', `12 soon\n${process.pid} ${start}`, `12\n${process.pid} ${start}`])
        expect(await startOfProcess(12, platform, answering(text).ask)).toBeUndefined();
  });
});

describe('a question to a program of the system', () => {
  it('gives what the program prints, in the zone UTC and in English', async () => {
    expect(await askSystem([process.execPath, '-e', 'console.log(process.env.TZ, process.env.LC_ALL)'])).toBe('UTC C');
  });

  it('has no answer when the program fails or is not there', async () => {
    expect(await askSystem([process.execPath, '-e', 'console.log(1); process.exit(3)'])).toBeUndefined();
    expect(await askSystem(['no-such-program-here'])).toBeUndefined();
  });
});
