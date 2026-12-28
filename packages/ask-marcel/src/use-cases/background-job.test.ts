import { describe, expect, it } from 'bun:test';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { captureRejection } from '../test-helpers/capture-rejection.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { DiskFake, DiskFakeSeed } from '../test-helpers/disk-fake.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { LoggerFake } from '../test-helpers/logger-fake.ts';
import type { ProcessesFake } from '../test-helpers/processes-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { SchedulerFake } from '../test-helpers/scheduler-fake.ts';
import { createSchedulerFake } from '../test-helpers/scheduler-fake.ts';
import { createAlone } from './alone.ts';
import type { BackgroundJob } from './background-job.ts';
import { createBackgroundJob } from './background-job.ts';
import type { BackgroundAct, BackgroundStatus } from './background.ts';
import { createBackground } from './background.ts';
import type { Alone } from './alone.ts';
import type { ProcessError, ProcessRun } from './ports/processes.ts';
import type { StepError } from './ports/step-error.ts';

const USER = 'C:/Users/ada/AppData/Local/ask-marcel';
const [STATE, RUN_LOCK] = [`${USER}/background-job.json`, `${USER}/background-job-run.lock`];
const NOW = '2026-12-07T09:00:00.000Z';
const [NORTH, SOUTH] = ['C:/work/north', 'C:/work/south'];
const HOURS = { days: ['mon'], from: '07:00', to: '17:00' };

type Computer = { readonly disk: DiskFake; readonly scheduler: SchedulerFake; readonly processes: ProcessesFake; readonly logger: LoggerFake };
const newComputer = (seed: DiskFakeSeed = {}, outcomes: Readonly<Record<string, Result<ProcessRun, ProcessError>>> = {}): Computer => ({
  disk: createDiskFake({ ...seed, texts: { [`${USER}/update.json`]: '{}', ...seed.texts } }),
  scheduler: createSchedulerFake(),
  processes: createProcessesFake(outcomes, { running: [7, 8] }),
  logger: createLoggerFake(),
});
// The program of one version of Ask Marcel on this computer.
const jobOn = ({ disk, scheduler, processes, logger }: Computer, exe = 'C:/test-3/ask-marcel.exe'): BackgroundJob => {
  const deps = { files: disk.files, folders: disk.folders, processes, clock: createClockFake(NOW, 0), pid: 7 };
  const aloneOn = (name: string): Alone => createAlone({ ...deps, home: USER, name, step: 'background-job' });
  return createBackgroundJob({
    ...deps,
    logger,
    scheduler,
    userFolder: USER,
    self: [exe],
    root: 'C:/',
    alone: aloneOn('background-job'),
    aloneRunning: aloneOn('background-job-run'),
  });
};
const say = async (computer: Computer, workspace: string, act: BackgroundAct, store?: string): Promise<Result<BackgroundStatus, StepError>> => {
  const home = `${workspace}/.marcel`;
  const deps = { files: computer.disk.files, processes: computer.processes, clock: createClockFake(NOW, 0), pid: 7, home, computerZone: 'UTC' };
  return createBackground({ ...deps, store: store ?? `${home}/store`, workspace, job: jobOn(computer) })(act);
};
const ON: BackgroundAct = { kind: 'on', hours: HOURS };
const stateIn = ({ disk }: Computer): unknown => JSON.parse(disk.texts.get(STATE) ?? 'null');
const startedIn = ({ processes }: Computer): ReadonlyArray<string | undefined> => processes.started.map(({ command }) => command.at(-1));
const tick = (folder: string): ReadonlyArray<string> => ['C:/test-3/ask-marcel.exe', 'background', '--tick', '--workspace', folder];

describe('the job of the background update', () => {
  it('comes with the first yes, serves each work folder, and goes with the last no', async () => {
    const computer = newComputer();
    expect(await say(computer, NORTH, { kind: 'status' })).toMatchObject({ value: { state: 'never-asked', job: 'not-needed' } });
    expect(await say(computer, NORTH, ON)).toMatchObject({ value: { state: 'waiting', job: 'there' } });
    await say(computer, SOUTH, ON);
    await say(computer, NORTH, ON);

    const command = ['C:/test-3/ask-marcel.exe', 'background-job'];
    expect(stateIn(computer)).toEqual({ folders: [SOUTH, NORTH], command, isHeld: false });
    expect(computer.scheduler.job).toEqual(command);
    expect(JSON.parse(computer.disk.texts.get(`${NORTH}/.marcel/background.json`) ?? '')).toMatchObject({ isOn: true, hasJob: true });

    expect(await say(computer, NORTH, { kind: 'off' })).toMatchObject({ value: { state: 'off', job: 'not-needed' } });
    expect([stateIn(computer), computer.scheduler.job]).toEqual([{ folders: [SOUTH], command, isHeld: false }, command]);
    await say(computer, SOUTH, { kind: 'off' });
    expect([stateIn(computer), computer.scheduler.job]).toEqual([{ folders: [], command: [], isHeld: false }, undefined]);
  });

  it('a pause keeps the job, which has nothing to do then', async () => {
    const computer = newComputer();
    await say(computer, NORTH, ON);
    expect(await say(computer, NORTH, { kind: 'pause', until: '2026-12-09' })).toMatchObject({ value: { state: 'paused', job: 'there' } });
  });

  it('a yes with no job is no yes: the answer says that a company can forbid it, and nothing is kept', async () => {
    const computer = newComputer();
    computer.scheduler.forbidden.add('make');
    const refused = await say(computer, NORTH, ON);

    expect(refused).toMatchObject({ error: { message: 'the background update is not on: the computer refused it. Your company can forbid such a job' } });
    expect(computer.disk.texts.has(`${NORTH}/.marcel/background.json`)).toBe(false);
    expect(stateIn(computer)).toEqual({ folders: [], command: [], isHeld: false });
    const elsewhere = await say(newComputer(), NORTH, ON, 'D:/copy');
    expect(elsewhere).toMatchObject({ error: { message: expect.stringContaining('needs the copy in its own place') } });
  });

  it('a state that cannot be written is no word of the company: the owner can say yes again', async () => {
    const refused = await say(newComputer({ fail: { write: STATE } }), NORTH, ON);

    expect(refused).toMatchObject({ error: { message: `the background update is not on: write-failed ${STATE}` } });
  });

  it('a no counts also when the job cannot be deleted, and says so; a no with no job asks nobody', async () => {
    const computer = newComputer();
    await say(computer, NORTH, ON);
    computer.scheduler.forbidden.add('remove');

    expect(await jobOn(computer).leave(SOUTH)).toEqual(ok(true));
    expect(await say(computer, SOUTH, { kind: 'off' })).toMatchObject({ ok: true });
    expect(await say(computer, NORTH, { kind: 'off' })).toMatchObject({ error: { message: expect.stringContaining('is off, but its job is still in the scheduler') } });
    await jobOn(computer).run();
    expect(startedIn(computer)).toEqual([]);
  });

  it('a state that cannot be written makes no job', async () => {
    const computer = newComputer({ fail: { write: STATE } });
    expect(await jobOn(computer).join(NORTH)).toEqual(err({ step: 'background-job', cause: 'write-failed', message: `write-failed ${STATE}` }));
    expect(computer.scheduler.job).toBeUndefined();
  });
});

const TEST_4 = 'C:/test-4/ask-marcel.exe';

describe('a job is never left for nobody, and never missing without a word', () => {
  it('a newer program that comes while the last folder says no makes no job again', async () => {
    const computer = newComputer();
    await say(computer, NORTH, ON);
    await Promise.all([jobOn(computer).leave(NORTH), jobOn(computer, TEST_4).correct()]);

    expect([stateIn(computer), computer.scheduler.job]).toMatchObject([{ folders: [] }, undefined]);
  });

  it.each([false, true])('a stop while the job is made is repaired by the next start (after a hold: %p)', async (isAfterHold) => {
    const computer = newComputer();
    await say(computer, NORTH, ON);
    if (isAfterHold) await jobOn(computer).hold();
    computer.scheduler.making = 'stops';
    expect(await captureRejection(jobOn(computer, TEST_4).correct())).toBeInstanceOf(Error);
    computer.scheduler.making = 'works';
    computer.disk.texts.delete(`${USER}/background-job.lock`);
    await jobOn(computer, TEST_4).correct();

    expect(computer.scheduler.job).toEqual([TEST_4, 'background-job']);
    expect(stateIn(computer)).toEqual({ folders: [NORTH], command: [TEST_4, 'background-job'], isHeld: false });
  });

  it('a first yes that was stopped before it was kept brings no job, and a drive that comes back gets its job', async () => {
    const computer = newComputer();
    expect(await jobOn(computer).join(NORTH)).toEqual(ok(true));
    await computer.scheduler.remove();
    await jobOn(computer, TEST_4).correct();
    expect([stateIn(computer), computer.scheduler.job]).toMatchObject([{ folders: [NORTH] }, undefined]);
    computer.disk.texts.set(`${NORTH}/.marcel/background.json`, JSON.stringify({ ...HOURS, isOn: true, since: NOW, pausedUntil: null }));
    await jobOn(computer, TEST_4).correct();
    expect(computer.scheduler.job).toEqual([TEST_4, 'background-job']);
  });

  it('a no in one folder while another one says yes leaves the job for the yes', async () => {
    const computer = newComputer();
    await say(computer, SOUTH, ON);
    const { files } = computer.disk;
    // The no of SOUTH comes when NORTH has joined, and its yes is not on the disk yet.
    const writeText: typeof files.writeText = async (path, text) => {
      if (path === `${NORTH}/.marcel/background.json`) await say(computer, SOUTH, { kind: 'off' });
      return files.writeText(path, text);
    };
    const between = { ...computer, disk: { ...computer.disk, files: { ...files, writeText } } };

    expect(await say(between, NORTH, ON)).toMatchObject({ value: { state: 'waiting', job: 'there' } });
    expect(stateIn(computer)).toMatchObject({ folders: [NORTH], isHeld: false });
  });

  it('a job that Windows took but answered too late goes away with the refusal, and stays when another folder needs it', async () => {
    const [first, second] = [newComputer(), newComputer()];
    first.scheduler.making = 'late';
    expect(await say(first, NORTH, ON)).toMatchObject({ ok: false });
    expect([stateIn(first), first.scheduler.job]).toMatchObject([{ folders: [] }, undefined]);
    await say(second, NORTH, ON);
    second.scheduler.making = 'late';
    expect(await say(second, SOUTH, ON)).toMatchObject({ ok: false });
    expect(stateIn(second)).toMatchObject({ folders: [NORTH], isHeld: false });
    expect(second.scheduler.job).toBeDefined();
  });

  it('a work folder that was moved holds no job, and its new place says that the job does not serve it yet', async () => {
    const computer = newComputer();
    await say(computer, NORTH, ON);
    const setting = `${NORTH}/.marcel/background.json`;
    computer.disk.texts.set(`${SOUTH}/.marcel/background.json`, computer.disk.texts.get(setting) ?? '');
    computer.disk.texts.delete(setting);

    expect(await say(computer, SOUTH, { kind: 'status' })).toMatchObject({ value: { state: 'waiting', job: 'missing' } });
    expect(await say(computer, SOUTH, ON)).toMatchObject({ value: { job: 'there' } });
    expect(await say(computer, SOUTH, { kind: 'off' })).toMatchObject({ ok: true });
    expect([stateIn(computer), computer.scheduler.job]).toMatchObject([{ folders: [] }, undefined]);
  });

  it('one folder in two spellings is one folder', async () => {
    const computer = newComputer();
    expect([await jobOn(computer).join('C:/Work'), await jobOn(computer).join('c:/work')]).toEqual([ok(true), ok(true)]);
    expect(stateIn(computer)).toMatchObject({ folders: ['c:/work'] });
    expect(await jobOn(computer).isThere('C:/WORK')).toBe(true);
    await jobOn(computer).leave('C:/Work');
    expect([stateIn(computer), computer.scheduler.job]).toMatchObject([{ folders: [] }, undefined]);
  });

  it('a yes that cannot be written takes the job away again, and an older yes keeps it', async () => {
    const setting = `${NORTH}/.marcel/background.json`;
    const computer = newComputer({ fail: { write: setting } });
    expect(await say(computer, NORTH, ON)).toMatchObject({ ok: false });
    expect(computer.scheduler.job).toBeUndefined();
    const older = JSON.stringify({ ...HOURS, isOn: true, since: NOW, pausedUntil: null });
    const second = newComputer({ texts: { [setting]: older }, fail: { write: setting } });
    expect(await say(second, NORTH, ON)).toMatchObject({ ok: false });
    expect(stateIn(second)).toMatchObject({ folders: [NORTH] });
    expect(second.scheduler.job).toBeDefined();
  });
});

describe('one start of the job', () => {
  it('updates each folder whose owner said yes, one after the other, also after one that failed', async () => {
    const late = err<ProcessError>({ kind: 'timed-out', message: 'late' });
    const computer = newComputer({}, { [tick(NORTH).join(' ')]: late });
    for (const folder of [NORTH, 'C:/work/gone', SOUTH]) await say(computer, folder, ON);
    computer.disk.texts.delete('C:/work/gone/.marcel/background.json');

    expect(await jobOn(computer).run()).toEqual(ok({ folders: 2 }));
    expect(computer.processes.started).toEqual([NORTH, SOUTH].map((folder) => ({ command: tick(folder), cwd: 'C:/', timeoutMs: 4_500_000 })));
    expect(computer.logger.calls).toMatchObject([{ event: 'background.notStarted', meta: { kind: 'timed-out' } }]);
    // Both have the time of this start, though none of these updates wrote one.
    for (const folder of [NORTH, SOUTH]) expect(JSON.parse(computer.disk.texts.get(`${folder}/.marcel/background-start.json`) ?? '')).toEqual({ at: NOW });
    expect(computer.disk.texts.has('C:/work/gone/.marcel/background-start.json')).toBe(false);
    expect(computer.disk.texts.has(RUN_LOCK)).toBe(false);
  });
});

describe('an update of Ask Marcel', () => {
  it('the first command of the new program makes the job new, and the next one leaves it', async () => {
    const computer = newComputer();
    const newer = jobOn(computer, 'C:/test-4/ask-marcel.exe');
    await newer.correct();
    expect(computer.disk.texts.has(STATE)).toBe(false);
    await say(computer, NORTH, ON);
    await newer.correct();
    expect(computer.scheduler.job).toEqual(['C:/test-4/ask-marcel.exe', 'background-job']);
    computer.scheduler.job = undefined;
    await newer.correct();
    expect(computer.scheduler.job).toBeUndefined();
  });

  it('a job that cannot be made new costs only a line in the log', async () => {
    const computer = newComputer();
    await say(computer, NORTH, ON);
    computer.scheduler.forbidden.add('make');
    await jobOn(computer, 'C:/test-4/ask-marcel.exe').correct();
    expect(computer.logger.calls).toMatchObject([{ event: 'background.jobOld', meta: { cause: 'not-allowed' } }]);
    expect(stateIn(computer)).toMatchObject({ command: ['C:/test-3/ask-marcel.exe', 'background-job'] });
  });

  it('the hold takes the job away, waits for the update that runs, and the same program at the same place makes it again', async () => {
    const lock = JSON.stringify({ pid: 8, at: NOW });
    const computer = newComputer({
      onWait: (texts) => {
        texts.delete(RUN_LOCK);
      },
    });
    expect(await jobOn(computer).hold()).toEqual(ok({ result: 'no-job' }));
    await say(computer, NORTH, ON);
    computer.disk.texts.set(RUN_LOCK, lock);

    expect(await jobOn(computer).hold()).toEqual(ok({ result: 'held' }));
    expect(computer.disk.waits).toEqual([2000]);
    expect([stateIn(computer), computer.scheduler.job]).toMatchObject([{ folders: [NORTH], isHeld: true }, undefined]);
    // A start that came in the meantime begins no update.
    expect(await jobOn(computer).run()).toEqual(ok({ folders: 0 }));
    await jobOn(computer).correct();
    expect(stateIn(computer)).toMatchObject({ isHeld: false });
    expect(computer.scheduler.job).toBeDefined();
  });

  it('the hold leaves the job when it cannot note that: else nothing would make it again', async () => {
    const texts = { [STATE]: JSON.stringify({ folders: [NORTH], command: ['x'], isHeld: false }) };
    const computer = newComputer({ texts, fail: { write: STATE } });
    computer.scheduler.job = ['x'];
    expect(await jobOn(computer).hold()).toMatchObject({ error: { cause: 'write-failed' } });
    expect(computer.scheduler.job).toEqual(['x']);
  });

  it('the hold says "busy" after a minute and a half, and names a job that it cannot take away', async () => {
    const computer = newComputer();
    await say(computer, NORTH, ON);
    computer.disk.texts.set(RUN_LOCK, JSON.stringify({ pid: 8, at: NOW }));
    expect(await jobOn(computer).hold()).toEqual(ok({ result: 'busy' }));
    expect(computer.disk.waits).toHaveLength(45);
    computer.scheduler.forbidden.add('remove');
    expect(await jobOn(computer).hold()).toMatchObject({ error: { cause: 'not-allowed' } });
  });
});
