import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import type { DiskFakeSeed } from '../test-helpers/disk-fake.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { SchedulerFake } from '../test-helpers/scheduler-fake.ts';
import { createSchedulerFake } from '../test-helpers/scheduler-fake.ts';
import type { BackgroundJob } from './background-job.ts';
import { createBackgroundJob } from './background-job.ts';
import type { BackgroundAct, BackgroundStatus } from './background.ts';
import { createBackground } from './background.ts';

const USER = 'C:/Users/ada/AppData/Local/ask-marcel';
const [NORTH, SOUTH] = ['C:/work/north', 'C:/work/south'];
const DAY = 86_400_000;
const START = Date.parse('2026-12-01T09:00:00.000Z');
const HOURS = { days: ['mon', 'tue'], from: '07:00', to: '17:00' };
const ON: BackgroundAct = { kind: 'on', hours: HOURS };

type World = {
  readonly time: { now: number };
  readonly texts: Map<string, string>;
  readonly scheduler: SchedulerFake;
  readonly job: BackgroundJob;
  readonly updates: () => number;
  readonly logged: () => ReadonlyArray<object>;
  readonly say: (folder: string, act: BackgroundAct) => Promise<BackgroundStatus>;
};
const newWorld = (seed: DiskFakeSeed = {}): World => {
  const time = { now: START };
  const [disk, scheduler, processes, logger] = [createDiskFake(seed), createSchedulerFake(), createProcessesFake(), createLoggerFake()];
  const deps = { files: disk.files, folders: disk.folders, processes, clock: { now: () => new Date(time.now) }, pid: 7 };
  const locks: Pick<Parameters<typeof createBackgroundJob>[0], 'alone' | 'aloneRunning'> = { alone: async (work) => work(), aloneRunning: async (work) => work() };
  const job = createBackgroundJob({ ...deps, ...locks, logger, scheduler, userFolder: USER, self: ['C:/ask-marcel.exe'], root: 'C:/' });
  const say = async (workspace: string, act: BackgroundAct): Promise<BackgroundStatus> => {
    const home = `${workspace}/.marcel`;
    const answer = await createBackground({ ...deps, home, store: `${home}/store`, computerZone: 'UTC', workspace, job })(act);
    if (!answer.ok) throw new Error(answer.error.message);
    return answer.value;
  };
  return { time, texts: disk.texts, scheduler, job, updates: () => processes.started.length, logged: () => logger.calls, say };
};
// Two folders with a yes, one use, and then some days with nobody.
const unusedFor = async (days: number, seed?: DiskFakeSeed): Promise<World> => {
  const world = newWorld(seed);
  for (const folder of [NORTH, SOUTH]) await world.say(folder, ON);
  await world.job.noteUse(NORTH);
  world.time.now = START + days * DAY;
  return world;
};
const settingIn = ({ texts }: World, folder: string): unknown => JSON.parse(texts.get(`${folder}/.marcel/background.json`) ?? 'null');

describe('the background update of a person who does not use Ask Marcel any more', () => {
  it('goes on for 14 days, then it switches itself off in each folder, and the job goes away', async () => {
    const world = await unusedFor(13);
    expect(await world.job.run()).toEqual(ok({ folders: 2 }));

    world.time.now = START + 14 * DAY;
    expect(await world.job.run()).toEqual(ok({ folders: 0 }));
    expect(world.updates()).toBe(2);
    expect(world.scheduler.job).toBeUndefined();
    expect(await world.job.folders()).toEqual([]);
    expect(world.logged()).toEqual([{ level: 'info', event: 'background.rested', meta: { folders: 2 } }]);
    for (const folder of [NORTH, SOUTH])
      expect(await world.say(folder, { kind: 'status' })).toMatchObject({ state: 'off', job: 'not-needed', restedAt: '2026-12-15T09:00:00.000Z' });
  });

  it('comes back with the same hours after a yes, for the folder of this yes', async () => {
    const world = await unusedFor(14);
    await world.job.run();
    await world.job.noteUse(NORTH);
    const status = await world.say(NORTH, { kind: 'on', hours: null });

    expect(status).toMatchObject({ hours: { days: ['mon', 'tue'], from: '07:00', to: '17:00' }, job: 'there' });
    expect(status).not.toHaveProperty('restedAt');
    expect(await world.job.run()).toEqual(ok({ folders: 1 }));
  });

  it('forgets the rest with a no too, so that the owner hears it one time', async () => {
    const world = await unusedFor(14);
    await world.job.run();

    expect(await world.say(NORTH, { kind: 'off' })).not.toHaveProperty('restedAt');
    expect(settingIn(world, NORTH)).toEqual({ days: ['mon', 'tue'], from: '07:00', to: '17:00', isOn: false, since: '2026-12-01T09:00:00.000Z', pausedUntil: null, hasJob: true });
  });

  it('goes on after a use of Ask Marcel', async () => {
    const world = await unusedFor(13);
    await world.job.noteUse(NORTH);
    expect(world.texts.get(`${USER}/last-use.json`)).toBe('{"at":"2026-12-14T09:00:00.000Z"}\n');
    world.time.now = START + 26 * DAY;
    expect(await world.job.run()).toEqual(ok({ folders: 2 }));
  });

  it.each([undefined, '', '{"at":null}', '{"at":"2099-01-01T00:00:00.000Z"}'])('with no good time of a use (%p), the 14 days begin at the next start', async (text) => {
    const world = newWorld(text === undefined ? {} : { texts: { [`${USER}/last-use.json`]: text } });
    await world.say(NORTH, ON);
    world.time.now = START + 100 * DAY;
    expect(await world.job.run()).toEqual(ok({ folders: 1 }));
    expect(world.texts.get(`${USER}/last-use.json`)).toBe('{"at":"2027-03-11T09:00:00.000Z"}\n');

    world.time.now = START + 113 * DAY;
    expect(await world.job.run()).toEqual(ok({ folders: 1 }));
    world.time.now = START + 114 * DAY;
    expect(await world.job.run()).toEqual(ok({ folders: 0 }));
  });

  it('goes on when the AI app lets nothing be written outside the work folder, and a use in one folder keeps both', async () => {
    const fail: { write?: string } = {};
    const world = await unusedFor(13, { fail });
    fail.write = `${USER}/last-use.json`;
    await world.job.noteUse(SOUTH);
    delete fail.write;
    world.time.now = START + 26 * DAY;
    expect(await world.job.run()).toEqual(ok({ folders: 2 }));
    world.time.now = START + 27 * DAY;
    expect(await world.job.run()).toEqual(ok({ folders: 0 }));
  });

  it('writes nothing into a folder with no background update', async () => {
    const world = newWorld();
    await world.job.noteUse('C:/work/other');
    expect(world.texts.keys().toArray()).toEqual([`${USER}/last-use.json`]);
  });

  it('notes no use when no folder has a yes', async () => {
    const world = newWorld();
    await world.say(NORTH, ON);
    world.texts.set(`${NORTH}/.marcel/background.json`, JSON.stringify({ ...HOURS, isOn: false, since: '2026-12-01T09:00:00.000Z' }));
    await world.job.run();
    expect(world.texts.has(`${USER}/last-use.json`)).toBe(false);
  });

  it('is off also when the computer refuses to delete the job, and the next start deletes it', async () => {
    const world = await unusedFor(14);
    world.scheduler.forbidden.add('remove');
    expect(await world.job.run()).toEqual(ok({ folders: 0 }));
    expect(settingIn(world, NORTH)).toMatchObject({ isOn: false });
    expect(await world.job.folders()).toHaveLength(2);
    // The owner heard it in one folder and said no, and the other one did not hear it.
    world.texts.set(`${NORTH}/.marcel/background.json`, JSON.stringify({ ...HOURS, isOn: false, since: '2026-12-01T09:00:00.000Z' }));

    world.scheduler.forbidden.clear();
    expect(await world.job.run()).toEqual(ok({ folders: 0 }));
    expect(world.scheduler.job).toBeUndefined();
  });

  it('goes on with the update when a setting cannot be written, and the next start switches the rest off', async () => {
    const fail: { write?: string } = {};
    const world = await unusedFor(14, { fail });
    fail.write = `${SOUTH}/.marcel/background.json`;
    expect(await world.job.run()).toEqual(ok({ folders: 1 }));
    expect(world.scheduler.job).toBeDefined();

    delete fail.write;
    await world.job.run();
    expect(settingIn(world, SOUTH)).toMatchObject({ isOn: false, restedAt: '2026-12-15T09:00:00.000Z' });
    expect(world.scheduler.job).toBeUndefined();
  });

  it('a folder that was deleted does not hold it', async () => {
    const world = await unusedFor(14);
    world.texts.delete(`${SOUTH}/.marcel/background.json`);
    await world.job.run();
    expect(world.scheduler.job).toBeUndefined();
  });

  it('a no of the owner is no rest: the job stays as it was', async () => {
    const world = await unusedFor(14);
    for (const folder of [NORTH, SOUTH]) world.texts.set(`${folder}/.marcel/background.json`, JSON.stringify({ ...HOURS, isOn: false, since: '2026-12-01T09:00:00.000Z' }));
    await world.job.run();
    expect(world.scheduler.job).toBeDefined();
  });
});
