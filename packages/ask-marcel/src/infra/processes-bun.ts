import { descendantsOf } from '../domain/process-tree.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { formatError } from '../domain/utilities/format-error.ts';
import { placeHere, startOfProcess } from './process-start.ts';
import type { ProcessError, Processes, ProcessOptions, ProcessRun } from '../use-cases/ports/processes.ts';

const MS_IN_SECOND = 1000;
// The end of the output holds the reason of a failure, so the end is what is kept.
const OUTPUT_LIMIT = 4000;
// A program that refuses its command line gives the reason before its help text, so then the start is kept too.
const MISUSE_EXIT = 2;
const START_LIMIT = 1000;
const shortOf = (text: string, exitCode: number): string =>
  exitCode === MISUSE_EXIT && text.length > OUTPUT_LIMIT ? `${text.slice(0, START_LIMIT - 1)}\n${text.slice(START_LIMIT - OUTPUT_LIMIT)}` : text.slice(-OUTPUT_LIMIT);

// The time that a program gets to end after a stop signal, and that the pipes get to end after their program.
const GRACE_MS = 2000;
// The time limit of `taskkill` and of `ps`.
const HELPER_LIMIT_MS = 5000;
const POLL_MS = 50;

const LATE = Symbol('late');

// The value of the promise, or LATE when it takes longer than the limit.
const within = async <T>(promise: Promise<T>, limitMs: number): Promise<T | typeof LATE> => {
  const { promise: late, resolve } = Promise.withResolvers<typeof LATE>();
  const timer = setTimeout(() => resolve(LATE), limitMs);
  try {
    return await Promise.race([promise, late]);
  } finally {
    clearTimeout(timer);
  }
};

// Reads a pipe to its end, or to `close`. A process that the program left can keep the pipe open with no end.
type Reading = { readonly ended: Promise<void>; readonly text: () => string; readonly close: () => Promise<void> };

const readingOf = (stream: ReadableStream<Uint8Array>): Reading => {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let text = '';
  const readAll = async (): Promise<void> => {
    try {
      for (let part = await reader.read(); !part.done; part = await reader.read()) text += decoder.decode(part.value, { stream: true });
    } catch {
      // A pipe that breaks is at its end.
    }
  };
  return { ended: readAll(), text: () => text, close: async () => reader.cancel() };
};

// Signal 0 sends nothing: it asks if the process is there. EPERM: it is there, and it belongs to another user.
const isRunning = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as { readonly code?: unknown }).code === 'EPERM';
  }
};

// A process that ended before its signal, or that belongs to another user, gives an error: there is nothing to do.
const signal = (pid: number, name: 'SIGTERM' | 'SIGKILL'): void => {
  try {
    process.kill(pid, name);
  } catch {
    // Nothing to stop.
  }
};

// The output of a helper program of the system, or '' when it cannot start or passes its limit.
const helperOutput = async (command: ReadonlyArray<string>): Promise<string> => {
  try {
    const helper = Bun.spawn([...command], { stdin: 'ignore', stdout: 'pipe', stderr: 'ignore', windowsHide: true });
    const output = await within(new Response(helper.stdout).text(), HELPER_LIMIT_MS);
    helper.kill();
    return output === LATE ? '' : output;
  } catch {
    return '';
  }
};

// Stops a program and each program that it started. The parent must still be there: the system finds the others through it.
const stopTree = async (pid: number): Promise<void> => {
  const isWindows = process.platform === 'win32';
  if (isWindows) await helperOutput(['taskkill', '/T', '/F', '/PID', String(pid)]);
  const tree = isWindows ? [pid] : [...descendantsOf(pid, await helperOutput(['ps', '-A', '-o', 'pid=,ppid='])), pid];
  // SIGTERM first: a git that gets it removes its lock files.
  for (const one of tree) signal(one, 'SIGTERM');
  for (let waited = 0; waited < GRACE_MS && tree.some((one) => isRunning(one)); waited += POLL_MS) await Bun.sleep(POLL_MS);
  for (const one of tree) signal(one, 'SIGKILL');
};

// The programs that did not end so far. After `stopAll` no `run` gives an answer and none starts a program: this program ends, and it
// must not take the stop for a failure of a source, or go on with the next one.
type Running = { readonly pids: Set<number>; readonly isStopped: () => boolean };
const never = async (): Promise<never> => Promise.withResolvers<never>().promise;

// The last words of a program that was stopped can say what it was doing.
const timedOut = (timeoutMs: number, text: string): ProcessError => {
  const output = text.trim().slice(-OUTPUT_LIMIT);
  return { kind: 'timed-out', message: `stopped after ${timeoutMs / MS_IN_SECOND} seconds`, ...(output !== '' && { output }) };
};

// The time limit is hard: at the limit, the call stops the program with the programs that it started, closes the pipes
// and returns, also when one of them lives on. A program that ended by itself can leave one that keeps the pipes (a
// helper of git or ssh): the call then returns after a short wait, and does not stop it.
// No `timeout` option of Bun.spawn: on Windows it reported a signal for a program that had ended by itself (probe of
// 17 Nov 2026, Bun 1.4.4), and it stops only the program itself.
// `env: process.env` in this call and in startProcess: with no `env`, Bun hands over the environment that this program got
// at its start. The two are the same for a person, since nothing here changes process.env. In a test they are not: the
// guard of src/test-helpers/no-token-preload.ts takes the sign-in away there, also from a tool that a test starts.
const runProcess = async (resolve: Resolve, running: Running, command: ReadonlyArray<string>, options: ProcessOptions): Promise<Result<ProcessRun, ProcessError>> => {
  if (running.isStopped()) return never();
  try {
    const [program = '', ...rest] = command;
    const child = Bun.spawn([...resolve(program), ...rest], { cwd: options.cwd, env: process.env, stdout: 'pipe', stderr: 'pipe', windowsHide: true });
    const pipes = [readingOf(child.stdout), readingOf(child.stderr)];
    running.pids.add(child.pid);
    const exitCode = await within(child.exited, options.timeoutMs);
    if (running.isStopped()) return await never();
    await (exitCode === LATE ? stopTree(child.pid) : within(Promise.all(pipes.map(async (pipe) => pipe.ended)), GRACE_MS));
    await within(Promise.all(pipes.map(async (pipe) => pipe.close())), GRACE_MS);
    running.pids.delete(child.pid);
    // With the pipes closed, a program that did not stop does not keep this one alive.
    child.unref();
    const [stdout = '', stderr = ''] = pipes.map((pipe) => pipe.text());
    if (exitCode === LATE) return err(timedOut(options.timeoutMs, `${stdout}\n${stderr}`));
    return ok({ exitCode, output: options.wholeStdout === true ? stdout : shortOf(`${stdout}${stderr}`, exitCode) });
  } catch (error) {
    return err({ kind: 'not-started', message: formatError(error) });
  }
};

// The program name of a command, mapped to the command that starts it: the tool of the package (a program,
// or ask-marcel.exe tool <name>) before the PATH.
export type Resolve = (program: string) => ReadonlyArray<string>;

// A program that goes on after this one: detached, with no window, and no pipe that would keep this program alive.
// It sets its own time limit (store-setup stops ask-marcel-office-sync after 4 hours), so no timer is set here.
const startProcess = (command: ReadonlyArray<string>, cwd: string): Result<number, ProcessError> => {
  try {
    const child = Bun.spawn([...command], { cwd, env: process.env, detached: true, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore'] });
    child.unref();
    return ok(child.pid);
  } catch (error) {
    return err({ kind: 'not-started', message: formatError(error) });
  }
};

// `plugins`: starts a program that is stopped by `stopAll`, as at the time limit, when Ask Marcel is asked to end. What the others
// start goes on to its own end: a sign-in that is cut can cost the owner a new one, and the sync tool has no clean stop.
export type BunProcesses = Processes & { readonly plugins: Processes; readonly stopAll: () => Promise<void> };

export const createBunProcesses = (resolve: Resolve = (program) => [program]): BunProcesses => {
  const pids = new Set<number>();
  let isStopped = false;
  const startedIn = (own: Set<number>): Processes => ({
    run: async (command, options) => runProcess(resolve, { pids: own, isStopped: () => isStopped }, command, options),
    start: (command, options) => startProcess(command, options.cwd),
    isRunning,
    startOf: startOfProcess,
    placeHere: async () => placeHere(),
  });
  return {
    ...startedIn(new Set()),
    plugins: startedIn(pids),
    stopAll: async () => {
      isStopped = true;
      await Promise.all([...pids].map(async (pid) => stopTree(pid)));
    },
  };
};
