import { describe, expect, it } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createBunProcesses } from './processes-bun.ts';

// A child program can take seconds to start on a busy Windows machine, so these tests get more
// time than the default of the runner.
const TEST_LIMIT = 60_000;
const HERE = { cwd: process.cwd(), timeoutMs: 45_000 };

// A program that lives 2 minutes and adds one character to its file again and again. It takes the pipes of its parent.
const LONG_LIFE_MS = 120_000;
const SOON_MS = 60_000;
const LONG_PROGRAM = `import { appendFileSync } from 'node:fs';
const end = Date.now() + ${LONG_LIFE_MS};
while (Date.now() < end) { appendFileSync(process.argv[2], '.'); await Bun.sleep(50); }`;

type Family = { readonly folder: string; readonly ticks: () => number; readonly waits: ReadonlyArray<string>; readonly leaves: ReadonlyArray<string> };

// `waits`: a shell that waits for the long program. `leaves`: a shell that starts it in the background and ends with code 0.
// The shell is not a Bun program: on Windows, the children of a Bun program end with it.
const familyOf = (): Family => {
  const folder = mkdtempSync(path.join(tmpdir(), 'ask-marcel-tree-'));
  const [script, file] = [path.join(folder, 'long.ts'), path.join(folder, 'ticks.txt')];
  writeFileSync(script, LONG_PROGRAM);
  writeFileSync(file, '');
  const long = [process.execPath, script, file];
  const ticks = (): number => readFileSync(file, 'utf8').length;
  if (process.platform === 'win32') {
    // A file, because cmd reads the quotes of its arguments in its own way.
    const leave = path.join(folder, 'leave.cmd');
    writeFileSync(leave, ['@echo started', `@start "" /b "${long.join('" "')}"`, ''].join('\r\n'));
    return { folder, ticks, waits: ['cmd', '/c', ...long], leaves: ['cmd', '/c', leave] };
  }
  return { folder, ticks, waits: ['sh', '-c', '"$@"; echo end', 'sh', ...long], leaves: ['sh', '-c', 'echo started; "$@" &', 'sh', ...long] };
};

// The long program is there when its file grows.
const isAlive = async (family: Family): Promise<boolean> => {
  const before = family.ticks();
  await Bun.sleep(1500);
  return family.ticks() > before;
};

const started = async (family: Family): Promise<void> => {
  while (family.ticks() === 0) await Bun.sleep(50);
};

describe('starting the programs of a run', () => {
  it(
    'a program that ends gives its exit code and what it printed',
    async () => {
      const processes = createBunProcesses();

      const printed = await processes.run([process.execPath, '-e', 'console.log("42 tickets"); console.error("1 warning"); process.exit(3)'], HERE);

      expect(printed.ok && printed.value.exitCode).toBe(3);
      expect(printed.ok && printed.value.output).toContain('42 tickets');
      expect(printed.ok && printed.value.output).toContain('1 warning');
    },
    TEST_LIMIT
  );

  it(
    'a program that passes its time limit is stopped and reported as timed out',
    async () => {
      const stopped = await createBunProcesses().run([process.execPath, '-e', 'await Bun.sleep(120000)'], { cwd: process.cwd(), timeoutMs: 300 });

      expect(stopped).toEqual({ ok: false, error: { kind: 'timed-out', message: 'stopped after 0.3 seconds' } });
    },
    TEST_LIMIT
  );

  it(
    'a name that is no program is reported as not started',
    async () => {
      const missing = await createBunProcesses().run(['no-such-program-of-ask-marcel'], HERE);

      expect(!missing.ok && missing.error.kind).toBe('not-started');
    },
    TEST_LIMIT
  );

  it(
    'a program name goes through the resolver first, so that a run starts the tool of the package (a program, or ask-marcel.exe tool <name>) and not the one of the PATH',
    async () => {
      const asked: string[] = [];
      const processes = createBunProcesses((program) => {
        asked.push(program);
        return program === 'the-tool-of-the-package' ? [process.execPath, '-e', 'console.log("from the package", process.argv.slice(1).join(" "))'] : [program];
      });

      const printed = await processes.run(['the-tool-of-the-package', 'update', 'now'], HERE);

      expect(printed.ok && printed.value.output).toContain('from the package');
      expect(printed.ok && printed.value.output).toContain('update now');
      expect(asked).toEqual(['the-tool-of-the-package']);
    },
    TEST_LIMIT
  );

  it(
    'a program started in the background runs on with its own process id, and after its end the process is no longer there',
    async () => {
      const folder = mkdtempSync(path.join(tmpdir(), 'ask-marcel-start-'));
      const ended = path.join(folder, 'ended.txt');
      const processes = createBunProcesses();

      const pid = processes.start([process.execPath, '-e', `await Bun.sleep(300); await Bun.write(${JSON.stringify(ended)}, "ok")`], { cwd: process.cwd() });

      expect(pid.ok && pid.value > 0).toBe(true);
      expect(pid.ok && processes.isRunning(pid.value)).toBe(true);
      while (!(await Bun.file(ended).exists())) await Bun.sleep(50);
      const gone = async (id: number): Promise<boolean> => {
        for (let tries = 0; tries < 100 && processes.isRunning(id); tries += 1) await Bun.sleep(50);
        return !processes.isRunning(id);
      };
      expect(pid.ok && (await gone(pid.value))).toBe(true);
      expect(processes.isRunning(process.pid)).toBe(true);
      expect(!processes.start(['no-such-program-of-ask-marcel'], { cwd: process.cwd() }).ok).toBe(true);
      // The program runs in the current folder: Windows does not remove a folder that a process works in.
      rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    },
    TEST_LIMIT
  );

  it(
    'at the time limit the call returns, and the program that the child started is stopped too',
    async () => {
      const family = familyOf();
      const start = Date.now();

      const stopped = await createBunProcesses().run(family.waits, { cwd: process.cwd(), timeoutMs: 5000 });

      expect(stopped).toEqual({ ok: false, error: { kind: 'timed-out', message: 'stopped after 5 seconds' } });
      expect(Date.now() - start).toBeLessThan(SOON_MS);
      expect(await isAlive(family)).toBe(false);
      rmSync(family.folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    },
    LONG_LIFE_MS * 2
  );

  it(
    'a child that ended gives its exit code and its output at once, also when a program that it left keeps the pipes; that program lives on',
    async () => {
      const family = familyOf();
      const start = Date.now();

      const ended = await createBunProcesses().run(family.leaves, HERE);

      expect(ended.ok && ended.value.exitCode).toBe(0);
      expect(ended.ok && ended.value.output).toContain('started');
      expect(Date.now() - start).toBeLessThan(HERE.timeoutMs);
      await started(family);
      expect(await isAlive(family)).toBe(true);
      // The long program ends when its file is gone: its next write fails.
      rmSync(family.folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    },
    LONG_LIFE_MS * 2
  );

  it(
    'a program that made such a call ends by itself: no open pipe keeps it alive',
    async () => {
      const family = familyOf();
      const caller = path.join(family.folder, 'caller.ts');
      const adapter = path.join(import.meta.dir, 'processes-bun.ts');
      writeFileSync(
        caller,
        `import { createBunProcesses } from ${JSON.stringify(adapter)};
const run = await createBunProcesses().run(${JSON.stringify(family.leaves)}, { cwd: process.cwd(), timeoutMs: 45000 });
console.log('exit code', run.ok && run.value.exitCode);`
      );
      const start = Date.now();

      const called = Bun.spawn([process.execPath, caller], { stdout: 'pipe', stderr: 'ignore' });

      expect(await new Response(called.stdout).text()).toContain('exit code 0');
      expect(await called.exited).toBe(0);
      expect(Date.now() - start).toBeLessThan(SOON_MS);
      rmSync(family.folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    },
    LONG_LIFE_MS * 2
  );

  it(
    'with wholeStdout, a run gives all of stdout and nothing of stderr; with no option, it gives the end of the two',
    async () => {
      const program = [process.execPath, '-e', 'console.error("1 warning"); console.log("start" + "é".repeat(9000) + "end")'];

      const whole = await createBunProcesses().run(program, { ...HERE, wholeStdout: true });
      const short = await createBunProcesses().run(program, HERE);

      expect(whole.ok && whole.value.output.trim()).toBe(`start${'é'.repeat(9000)}end`);
      expect(short.ok && short.value.output).toHaveLength(4000);
    },
    TEST_LIMIT
  );

  it(
    'of a long output, the start stays only when the command line was refused: its reason is before a long help text',
    async () => {
      const said = 'console.log("no such flag"); console.log("0123456789".repeat(1000)); console.error("the end"); process.exit';
      const outputOf = async (exitCode: number): Promise<string> => {
        const run = await createBunProcesses().run([process.execPath, '-e', `${said}(${exitCode})`], HERE);
        return run.ok ? run.value.output : '';
      };
      const whole = `no such flag\n${'0123456789'.repeat(1000)}\nthe end\n`;

      expect(await outputOf(2)).toBe(`${whole.slice(0, 999)}\n${whole.slice(-3000)}`);
      expect(await outputOf(3)).toBe(whole.slice(-4000));
    },
    TEST_LIMIT
  );
});
