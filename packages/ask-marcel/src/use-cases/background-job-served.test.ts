import { expect, it } from 'bun:test';
import { jobStateText } from '../domain/job-state.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createSchedulerFake } from '../test-helpers/scheduler-fake.ts';
import type { BackgroundJob } from './background-job.ts';
import { createBackgroundJob } from './background-job.ts';

const USER = 'C:/Users/ada/AppData/Local/ask-marcel';

const jobWith = (texts: Readonly<Record<string, string>>): BackgroundJob => {
  const disk = createDiskFake({ texts });
  const deps = { files: disk.files, folders: disk.folders, processes: createProcessesFake(), clock: createClockFake('2026-12-07T09:00:00.000Z', 0), pid: 7 };
  const places = { userFolder: USER, self: ['C:/ask-marcel.exe'], root: 'C:/' };
  return createBackgroundJob({
    ...deps,
    ...places,
    logger: createLoggerFake(),
    scheduler: createSchedulerFake(),
    alone: async (work) => work(),
    aloneRunning: async (work) => work(),
  });
};

it('the job names the work folders that it serves, and none when it was never made', async () => {
  const state = jobStateText({ folders: ['C:/north', 'C:/south'], command: ['C:/ask-marcel.exe'], isHeld: false });
  expect(await jobWith({ [`${USER}/background-job.json`]: state }).folders()).toEqual(['C:/north', 'C:/south']);
  expect(await jobWith({}).folders()).toEqual([]);
});
