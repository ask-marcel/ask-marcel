import { describe, expect, it } from 'bun:test';
import type { Background } from '../domain/background.ts';
import type { PlanSignIn } from '../domain/plan-sign-in.ts';
import type { DiskFakeSeed } from '../test-helpers/disk-fake.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { BackgroundAct, BackgroundStatus } from './background.ts';
import { createBackground, stoppedForPlan } from './background.ts';

const HOME = 'C:/work/.marcel';
const [SETTING, LOG, LOCK] = [`${HOME}/background.json`, `${HOME}/background-log.json`, `${HOME}/background.lock`];
// Monday, 10:00 in Paris.
const NOW = '2026-12-07T09:00:00.000Z';
const HOURS = { days: ['mon', 'tue'], from: '07:00', to: '17:00' };
const ON: Background = { ...HOURS, isOn: true, since: '2026-12-01T08:00:00.000Z', pausedUntil: null };
const GOOD = { at: '2026-12-07T08:30:00.000Z', result: 'done', kind: 'small', seconds: 20 };
const BAD = { at: '2026-12-07T08:45:00.000Z', result: 'failed', cause: 'sign-in', reason: 'Microsoft wants you to sign in again.' };
const logText = (...runs: ReadonlyArray<object>): string => JSON.stringify({ lastGood: GOOD.at, runs });

type Done = { readonly status: BackgroundStatus | string; readonly kept: Background | undefined };
const act = async (order: BackgroundAct, texts: Readonly<Record<string, string>> = {}, fail: NonNullable<DiskFakeSeed['fail']> = {}, now = NOW): Promise<Done> => {
  const disk = createDiskFake({ texts, fail });
  const clock = { now: () => new Date(now) };
  const deps = { files: disk.files, processes: createProcessesFake({}, { running: [8] }), clock, pid: 7, home: HOME, store: `${HOME}/store`, computerZone: 'Europe/Paris' };
  const done = await createBackground({ ...deps, job: undefined, workspace: 'C:/work' })(order);
  const text = disk.texts.get(SETTING);
  return { status: done.ok ? done.value : done.error.message, kept: text === undefined ? undefined : JSON.parse(text) };
};
const setting = (background: Background): Readonly<Record<string, string>> => ({ [SETTING]: JSON.stringify(background) });

describe('the answer of the owner on the background update', () => {
  it('a yes keeps the hours, and the first one needs them', async () => {
    const [yes, bare] = [await act({ kind: 'on', hours: HOURS }), await act({ kind: 'on', hours: null })];

    expect(yes.kept).toEqual({ ...HOURS, isOn: true, since: NOW, pausedUntil: null });
    expect(yes.status).toEqual({ state: 'waiting', hours: HOURS, zone: 'Europe/Paris', pausedUntil: null, lastGood: null, last: null, stopped: null, job: 'not-possible' });
    expect(bare).toEqual({ status: 'background on needs --days, --from and --to the first time', kept: undefined });
  });

  it('a later yes ends a pause, takes the hours as they were or new ones, and forgets what failed before', async () => {
    const before = { ...setting({ ...ON, pausedUntil: '2026-12-08' }), [LOG]: logText(GOOD, BAD) };
    const again = await act({ kind: 'on', hours: null }, before);
    const other = await act({ kind: 'on', hours: { days: ['fri'], from: '08:00', to: '12:00' } }, before);

    expect(again.kept).toEqual({ ...ON, since: NOW });
    expect(again.status).toMatchObject({ state: 'waiting', stopped: null });
    expect(other.kept).toEqual({ days: ['fri'], from: '08:00', to: '12:00', isOn: true, since: NOW, pausedUntil: null });
    expect(other.status).toMatchObject({ state: 'outside-hours' });
  });

  it('a no is kept too, with the hours for later, so that nobody asks again', async () => {
    const [first, later] = [await act({ kind: 'off' }), await act({ kind: 'off' }, setting({ ...ON, pausedUntil: '2026-12-08' }))];

    expect(first.kept).toEqual({ days: [], from: '00:00', to: '00:00', isOn: false, since: NOW, pausedUntil: null });
    expect(first.status).toMatchObject({ state: 'off' });
    expect(later.kept).toEqual({ ...ON, isOn: false });
    const on = await act({ kind: 'on', hours: null }, setting(first.kept ?? ON));
    expect(on.status).toBe('background on needs --days, --from and --to the first time');
  });

  it('a pause needs a later day, in the zone of the owner, and an update that is on', async () => {
    const pause: BackgroundAct = { kind: 'pause', until: '2026-12-08' };
    const paused = await act(pause, setting(ON));

    expect(paused.kept).toEqual({ ...ON, pausedUntil: '2026-12-08' });
    expect(paused.status).toMatchObject({ state: 'paused', pausedUntil: '2026-12-08' });
    const late = await act(pause, setting(ON), {}, '2026-12-07T23:00:00.000Z');
    expect(late).toEqual({ status: 'background pause --until needs a day after today (2026-12-08)', kept: ON });
    const off = await act(pause);
    expect(off).toEqual({ status: 'the background update is not on, so there is nothing to pause', kept: undefined });
  });

  it('an answer that cannot be written is an error', async () => {
    const { status } = await act({ kind: 'off' }, {}, { write: SETTING });

    expect(status).toBe(`write-failed ${SETTING}`);
  });
});

const stateWith = async (texts: Readonly<Record<string, string>>): Promise<BackgroundStatus | string> => {
  const { status } = await act({ kind: 'status' }, texts);
  return status;
};

const lastRun = (at: string): Readonly<Record<string, string>> => ({ [`${HOME}/store/.last-update.json`]: JSON.stringify({ last_run: at }) });

describe('the state of the background update', () => {
  it('is only read: a question changes nothing', async () => {
    const { status, kept } = await act({ kind: 'status' });

    expect(status).toEqual({ state: 'never-asked', hours: null, zone: 'Europe/Paris', pausedUntil: null, lastGood: null, last: null, stopped: null, job: 'not-possible' });
    expect(kept).toBeUndefined();
  });

  it('names the last update, the last one that worked, and why it stopped', async () => {
    expect(await stateWith({ ...setting(ON), [LOG]: logText(GOOD, BAD) })).toEqual({
      state: 'waiting',
      hours: HOURS,
      zone: 'Europe/Paris',
      pausedUntil: null,
      lastGood: GOOD.at,
      last: { ...BAD, result: 'failed', cause: 'sign-in' },
      stopped: 'The background update has not worked since 09:30: Microsoft wants you to sign in again.',
      job: 'not-possible',
    });
  });

  it('asks for no sign-in when an update of a plan worked since', async () => {
    const texts = { ...setting(ON), [LOG]: logText(GOOD, BAD) };
    expect(await stateWith({ ...texts, ...lastRun('2026-12-07T08:45:21.001Z') })).toMatchObject({ stopped: null, last: { cause: 'sign-in' } });
    expect(await stateWith({ ...texts, ...lastRun('2026-12-07T08:44:00.000Z') })).toMatchObject({ stopped: expect.stringContaining('sign in again') });
    expect(await lineWith(null, BAD, { ...setting(ON), ...lastRun('2026-12-07T08:55:00.000Z') })).toBeNull();
  });

  it('is running while the start with the lock works, and a pause that is over is no pause', async () => {
    const lockOf = (pid: number): Readonly<Record<string, string>> => ({ ...setting(ON), [LOCK]: JSON.stringify({ pid, at: NOW }) });

    expect(await stateWith(lockOf(8))).toMatchObject({ state: 'running' });
    expect(await stateWith(lockOf(999))).toMatchObject({ state: 'waiting' });
    expect(await stateWith({ ...setting(ON), [LOCK]: '' })).toMatchObject({ state: 'waiting' });
    expect(await stateWith({ ...setting(ON), [LOCK]: JSON.stringify({ at: NOW, where: 'another computer' }) })).toMatchObject({ state: 'waiting' });
    expect(await stateWith(setting({ ...ON, pausedUntil: '2026-12-07' }))).toMatchObject({ state: 'waiting', pausedUntil: null });
  });
});

const lineWith = async (signIn: PlanSignIn | null, run: object = BAD, texts = setting(ON)): Promise<string | null> => {
  const { files } = createDiskFake({ texts: { ...texts, [LOG]: logText(GOOD, run, { at: '2026-12-07T08:50:00.000Z', result: 'busy' }) } });
  return stoppedForPlan({ files, home: HOME, store: `${HOME}/store` }, { now: new Date(NOW), zone: 'UTC' }, signIn);
};

// The line of a plan that knows that the sign-in is good.
const lineAfter = async (...runs: ReadonlyArray<object>): Promise<string | null> => {
  const { files } = createDiskFake({ texts: { ...setting(ON), [LOG]: logText(GOOD, BAD, ...runs) } });
  return stoppedForPlan({ files, home: HOME, store: `${HOME}/store` }, { now: new Date(NOW), zone: 'UTC' }, { status: 'ok', endsAt: null });
};

describe('the line at the top of the plan', () => {
  const LINE = 'The background update has not worked since 08:30: Microsoft wants you to sign in again.';

  it('names the sign-in only when the collect of the plan could not look at it: else the plan says how it is', async () => {
    expect([await lineWith(null), await lineWith({ status: 'not-checked' })]).toEqual([LINE, LINE]);
    expect([await lineWith({ status: 'ok', endsAt: null }), await lineWith({ status: 'needs-owner' })]).toEqual([null, null]);
    expect(await lineWith({ status: 'ok', endsAt: null }, { ...BAD, cause: 'browser' })).toBeNull();
  });

  it('names what failed beside the sign-in when the plan knows that the sign-in is good', async () => {
    const others = ['46', '47', '48'].map((minute) => ({ at: `2026-12-07T08:${minute}:00.000Z`, result: 'failed', cause: 'other', reason: 'there was no network.' }));

    expect(await lineAfter(...others.slice(1))).toBeNull();
    expect(await lineAfter(...others)).toBe('The background update has not worked since 08:30: there was no network.');
  });

  it('is not there when nobody switched it on', async () => {
    expect(await lineWith(null, BAD, {})).toBeNull();
  });

  it('names another reason also when the sign-in is good', async () => {
    const runs = ['35', '40', '45'].map((minute) => ({ at: `2026-12-07T08:${minute}:00.000Z`, result: 'failed', cause: 'other', reason: 'there was no network.' }));
    const texts = { ...setting(ON), [LOG]: logText(GOOD, ...runs) };
    const { files } = createDiskFake({ texts });

    expect(await stoppedForPlan({ files, home: HOME, store: `${HOME}/store` }, { now: new Date(NOW), zone: 'UTC' }, { status: 'ok', endsAt: null })).toBe(
      'The background update has not worked since 08:30: there was no network.'
    );
  });
});
