import { expect, it } from 'bun:test';
import { err } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { stoppedForPlan } from './background.ts';
import { createJobCheckedCollect } from './start-job-check.ts';

const [HOME, NOW] = ['C:/work/.marcel', '2026-12-09T09:00:00.000Z'];
const ON = { isOn: true, since: '2026-12-01T08:00:00.000Z', days: ['mon', 'tue', 'wed'], from: '07:00', to: '17:00', pausedUntil: null, hasJob: true };

type Played = { readonly order: ReadonlyArray<string>; readonly line: string | null };
// A plan on Wednesday. `works`: the job is there, and its start leaves its time.
const planWith = async ({ lastStart = '2026-12-07T09:00:00.000Z', works = false, hasScheduler = true, setting = ON as object }): Promise<Played> => {
  const disk = createDiskFake({ texts: { [`${HOME}/background.json`]: JSON.stringify(setting), [`${HOME}/background-start.json`]: JSON.stringify({ at: lastStart }) } });
  const order: string[] = [];
  const startNow = async (): Promise<void> => {
    order.push('start');
    if (works) disk.texts.set(`${HOME}/background-start.json`, JSON.stringify({ at: NOW }));
  };
  const places = { files: disk.files, home: HOME, store: `${HOME}/store` };
  const collect = createJobCheckedCollect({ ...places, clock: createClockFake(NOW, 0), computerZone: 'UTC', job: hasScheduler ? { startNow } : undefined }, async () => {
    order.push('collect');
    return err({ step: 'collect', cause: 'x', message: 'x' });
  });
  await collect([]);
  return { order, line: await stoppedForPlan(places, { now: new Date(NOW), zone: 'UTC' }, null) };
};

it('after a day with no start, the plan starts the job once: a computer that was only off gives no line', async () => {
  expect(await planWith({ works: true })).toEqual({ order: ['start', 'collect'], line: null });
});

it('a job that is gone gives the line', async () => {
  const line = 'The background update has not started since Monday 09:00. Say "Ask Marcel, switch on the background update".';
  expect(await planWith({})).toEqual({ order: ['start', 'collect'], line });
  expect(await planWith({ hasScheduler: false })).toEqual({ order: ['collect'], line });
});

it('starts nothing when a start came in time, or when the owner said no', async () => {
  expect(await planWith({ lastStart: '2026-12-09T08:30:00.000Z' })).toEqual({ order: ['collect'], line: null });
  expect(await planWith({ setting: { ...ON, isOn: false } })).toEqual({ order: ['collect'], line: null });
});
