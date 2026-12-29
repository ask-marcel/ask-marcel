/*
 * Lets the scheduler of the computer start the words of the background update for the zip for Bun: Bun with its full path, the two
 * settings files and the start file, in a folder with odd signs in its name. The program behind them only writes what it got into
 * a file, so nothing calls Microsoft 365. Only for a computer that nobody uses, such as a runner of GitHub (smoke-bun.ts).
 */
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { createSystemClock } from '../../src/infra/clock-system.ts';
import { createBunProcesses } from '../../src/infra/processes-bun.ts';
import { createLinuxScheduler, createMacScheduler } from '../../src/infra/scheduler-unix.ts';
import { createWindowsScheduler } from '../../src/infra/scheduler-windows.ts';
import type { Scheduler } from '../../src/use-cases/ports/scheduler.ts';

const [WAIT_MS, STEP_MS] = [90_000, 500];

const schedulerIn = (folder: string): Scheduler => {
  const processes = createBunProcesses();
  if (process.platform === 'win32')
    return createWindowsScheduler({ processes, clock: createSystemClock(), folder, systemRoot: process.env['SystemRoot'] ?? String.raw`C:\Windows` });
  if (process.platform === 'darwin') return createMacScheduler({ processes, wait: Bun.sleep, userHome: homedir(), userId: process.getuid?.() ?? 0 });
  return createLinuxScheduler({ processes, configFolder: path.join(homedir(), '.config') });
};

export type JobTrial = {
  // The folder `bin/` of the package.
  readonly bin: string;
  // A new folder for the copy that the scheduler starts.
  readonly folder: string;
  readonly start: (folder: string) => ReadonlyArray<string>;
};

export const tryJob = async ({ bin, folder, start }: JobTrial): Promise<{ readonly ok: boolean; readonly output: string }> => {
  mkdirSync(folder, { recursive: true });
  cpSync(bin, folder, { recursive: true, filter: (from) => !from.includes('node_modules') });
  const trace = path.join(folder, 'trace.json');
  writeFileSync(path.join(folder, 'program', 'main.js'), `require('node:fs').writeFileSync(${JSON.stringify(trace)}, JSON.stringify(process.argv.slice(1)));\n`);
  const scheduler = schedulerIn(folder);
  const made = await scheduler.make([...start(folder), 'background-job']);
  if (made.ok) await scheduler.startNow();
  for (let waited = 0; made.ok && waited < WAIT_MS && !existsSync(trace); waited += STEP_MS) await Bun.sleep(STEP_MS);
  await Bun.sleep(STEP_MS);
  const removed = await scheduler.remove();
  const isGone = !(await scheduler.isThere());
  const got = existsSync(trace) ? readFileSync(trace, 'utf8') : 'nothing';
  const ok = got === JSON.stringify([path.join(folder, 'ask-marcel.js'), 'background-job']) && removed.ok && isGone;
  return { ok, output: JSON.stringify({ made, got, removed, isGone }) };
};
