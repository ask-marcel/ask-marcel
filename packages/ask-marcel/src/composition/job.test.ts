import { expect, it } from 'bun:test';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { JobOptions } from './job.ts';
import { jobFor } from './job.ts';
import { parseOptions } from './options.ts';

const WINDOWS = { LOCALAPPDATA: String.raw`C:\Users\ada\AppData\Local`, SystemRoot: String.raw`C:\Windows` };
const jobWith = (more: Partial<JobOptions>): boolean =>
  jobFor({ processes: createProcessesFake(), logger: createLoggerFake(), self: ['ask-marcel.exe'], isPackage: true, platform: 'win32', environment: WINDOWS, ...more }) !==
  undefined;

it('only the program of the package can have a job, on Windows, Linux and Mac', () => {
  expect(jobWith({})).toBe(true);
  expect(jobWith({ environment: { LOCALAPPDATA: 'C:/Local', SYSTEMROOT: 'C:/Windows' } })).toBe(true);
  expect(jobWith({ isPackage: false })).toBe(false);
  for (const environment of [{ HOME: '/home/ada' }, { HOME: '/home/ada', XDG_CONFIG_HOME: '/home/ada/settings' }]) expect(jobWith({ platform: 'linux', environment })).toBe(true);
  // A Windows has no user number, so it cannot play a Mac.
  expect(jobWith({ platform: 'darwin', environment: { HOME: '/Users/ada' } })).toBe(process.platform !== 'win32');
  expect(jobWith({ platform: 'freebsd', environment: { HOME: '/home/ada' } })).toBe(false);
  expect(jobWith({ platform: 'linux', environment: {} })).toBe(false);
  for (const environment of [{ SystemRoot: 'C:/Windows' }, { LOCALAPPDATA: 'C:/Local' }]) expect(jobWith({ environment })).toBe(false);
});

it('the command of the job takes no work folder: it knows them all', () => {
  expect(parseOptions(['background-job'], 'C:/here')).toEqual({ ok: true, value: { command: 'background-job', isHold: false } });
  expect(parseOptions(['background-job', '--hold'], 'C:/here')).toEqual({ ok: true, value: { command: 'background-job', isHold: true } });
  expect(parseOptions(['background-job', '--workspace', 'C:/work'], 'C:/here')).toMatchObject({ ok: false });
});
