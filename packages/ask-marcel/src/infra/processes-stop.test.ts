import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { signalsToHear } from './stop-signals.ts';

// What is left of the programs that Ask Marcel started, when Ask Marcel itself is asked to end.
const TEST_LIMIT = 60_000;
const isWindows = process.platform === 'win32';
const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-stop-'));
// A long program adds one character to its file again and again, for one minute at most.
const LONG = path.join(root, 'long.ts');
writeFileSync(LONG, "import { appendFileSync } from 'node:fs';\nfor (let turn = 0; turn < 1200; turn += 1) { appendFileSync(process.argv[2], '.'); await Bun.sleep(50); }");
afterAll(() => {
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

const ticksOf = (file: string): number => readFileSync(file, 'utf8').length;
const isAlive = async (file: string): Promise<boolean> => {
  const before = ticksOf(file);
  await Bun.sleep(1000);
  return ticksOf(file) > before;
};

type Caller = { readonly name: string; readonly before?: string; readonly prefix?: ReadonlyArray<string>; readonly child?: (long: ReadonlyArray<string>) => ReadonlyArray<string> };
type Called = { readonly caller: Bun.Subprocess<'ignore', 'pipe', 'inherit'>; readonly ticks: string };

// A shell between the caller and the long program, as a plugin with a script of its own.
const inShell = (long: ReadonlyArray<string>): ReadonlyArray<string> => (isWindows ? ['cmd', '/c', ...long] : ['sh', '-c', '"$@"; echo end', 'sh', ...long]);

// A program that starts the long one, waits for it, and then starts a second one, as a collect does with its plugins.
const callerOf = async ({ name, before = '', prefix = [], child = inShell }: Caller): Promise<Called> => {
  const [script, ticks] = [path.join(root, `${name}.ts`), path.join(root, `${name}.txt`)];
  writeFileSync(ticks, '');
  const places = ['processes-bun.ts', 'stop-signals.ts'].map((file) => JSON.stringify(path.join(import.meta.dir, file)));
  const text = `import { createBunProcesses } from ${places[0]};
import { stopFirst } from ${places[1]};
const processes = createBunProcesses();
stopFirst(processes.stopAll);
${before}
await processes.run(${JSON.stringify(child([process.execPath, LONG, ticks]))}, { cwd: process.cwd(), timeoutMs: 50000 });
console.log('went on');
await processes.run(['no-such-program-of-ask-marcel'], { cwd: process.cwd(), timeoutMs: 1000 });
console.log('and on');`;
  writeFileSync(script, text);
  const caller = Bun.spawn([...prefix, process.execPath, script], { stdin: 'ignore', stdout: 'pipe', stderr: 'inherit' });
  while (ticksOf(ticks) === 0) await Bun.sleep(50);
  return { caller, ticks };
};

describe.skipIf(isWindows)('Ask Marcel, when another program or Ctrl+C asks it to end', () => {
  it(
    'stops its program with the program that this one started, starts no other one, and ends by the same signal',
    async () => {
      for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) {
        const { caller, ticks } = await callerOf({ name: signal });
        caller.kill(signal);
        expect(await new Response(caller.stdout).text()).toBe('');
        await caller.exited;
        expect(caller.signalCode).toBe(signal);
        expect(await isAlive(ticks)).toBe(false);
      }
    },
    TEST_LIMIT
  );

  it(
    'starts no program after the signal, also when it was between two of them',
    async () => {
      const { caller } = await callerOf({
        name: 'between',
        before: "process.on('SIGTERM', () => { void processes.run(['sh', '-c', 'echo late'], { cwd: '.', timeoutMs: 1000 }).then(() => console.log('late')); });",
      });
      caller.kill('SIGTERM');
      expect(await new Response(caller.stdout).text()).toBe('');
    },
    TEST_LIMIT
  );

  it(
    'lives on after two signals no longer than after one',
    async () => {
      const { caller } = await callerOf({ name: 'twice' });
      caller.kill('SIGTERM');
      caller.kill('SIGTERM');
      await caller.exited;
      expect(caller.signalCode).toBe('SIGTERM');
    },
    TEST_LIMIT
  );
});

describe.skipIf(process.platform !== 'linux')('Ask Marcel that was started with nohup', () => {
  it(
    'goes on when its terminal closes, and still ends when it is asked to',
    async () => {
      const { caller, ticks } = await callerOf({ name: 'nohup', prefix: ['nohup'] });
      caller.kill('SIGHUP');
      expect(await isAlive(ticks)).toBe(true);
      caller.kill('SIGTERM');
      await caller.exited;
      expect(await isAlive(ticks)).toBe(false);
    },
    TEST_LIMIT
  );
});

describe.skipIf(!isWindows)('Ask Marcel on Windows, where nothing can catch a hard end', () => {
  it(
    'takes the program that it started with it',
    async () => {
      const { caller, ticks } = await callerOf({ name: 'direct', child: (long) => long });
      caller.kill();
      await caller.exited;
      expect(await isAlive(ticks)).toBe(false);
    },
    TEST_LIMIT
  );

  it(
    'leaves what this program started',
    async () => {
      const { caller, ticks } = await callerOf({ name: 'shell' });
      caller.kill();
      await caller.exited;
      expect(await isAlive(ticks)).toBe(true);
    },
    TEST_LIMIT
  );
});

describe('which signals Ask Marcel hears', () => {
  it('leaves out each one that its starter told it to ignore', () => {
    expect(signalsToHear('Name:\tbun\nSigIgn:\t0000000000000000\n')).toEqual(['SIGHUP', 'SIGINT', 'SIGTERM']);
    expect(signalsToHear('Name:\tbun\nSigIgn:\t0000000001001001\n')).toEqual(['SIGINT', 'SIGTERM']);
    expect(signalsToHear('SigIgn:\t0000000000000002\n')).toEqual(['SIGHUP', 'SIGTERM']);
    expect(signalsToHear('SigIgn:\t0000000000004000\n')).toEqual(['SIGHUP', 'SIGINT']);
    expect(signalsToHear('a text with no such line')).toEqual(['SIGHUP', 'SIGINT', 'SIGTERM']);
  });

  it('leaves the closing terminal alone where the system does not tell', () => {
    expect(signalsToHear(undefined)).toEqual(['SIGINT', 'SIGTERM']);
  });
});
