import { describe, expect, it } from 'bun:test';
import type { Background } from '../domain/background.ts';
import type { BackgroundLog } from '../domain/background-log.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { DiskFake, DiskFakeSeed } from '../test-helpers/disk-fake.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createAlone } from './alone.ts';
import type { TickSummary } from './background-tick.ts';
import { createBackgroundTick } from './background-tick.ts';
import type { SignedInSummary, SignInCheck } from './keep-signed-in.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';

const HOME = 'C:/work/.marcel';
const STORE = `${HOME}/store`;
const [LOG, LOCK, LAST] = [`${HOME}/background-log.json`, `${HOME}/background.lock`, `${STORE}/.last-update.json`];
const START = `${HOME}/background-start.json`;
// Monday, 10:00 in Paris.
const NOW = '2026-12-07T09:00:00.000Z';
const ON: Background = { isOn: true, since: '2026-12-01T08:00:00.000Z', days: ['mon'], from: '07:00', to: '17:00', pausedUntil: null };
const OK: SignInCheck = { status: 'ok', renewed: false, endsAt: null };

const summaryOf = (more: Partial<SignedInSummary> = {}): Result<SignedInSummary, StepError> =>
  ok({ ok: true, startedAt: NOW, endedAt: NOW, storeBusy: false, sources: [], agentPlugins: [], signIn: OK, ...more });
const failedWith = (reason: string, signIn: SignInCheck = OK): Result<SignedInSummary, StepError> =>
  summaryOf({ ok: false, sources: [{ source: 'ask-marcel-office-sync', status: 'failed', seconds: 1, reason }], signIn });

type Seed = Pick<DiskFakeSeed, 'fail'> & { readonly at?: string; readonly setting?: Background | string; readonly texts?: Readonly<Record<string, string>> };
type Ran = {
  readonly summary: TickSummary | string;
  readonly disk: DiskFake;
  readonly asked: ReadonlyArray<boolean>;
  readonly log: BackgroundLog | undefined;
  readonly during: string | undefined;
  readonly logged: ReadonlyArray<unknown>;
};

// The disk with the folders that its files stand in.
const withFolders = ({ files, texts }: DiskFake): Files => ({
  ...files,
  listEntries: async (folder) => {
    const inside = texts.keys().filter((path) => path.startsWith(`${folder}/`));
    const names = new Set(inside.map((path) => path.slice(folder.length + 1).split('/', 1)[0] ?? ''));
    return ok([...names].map((name) => ({ name, isFolder: true, modifiedAt: NOW })));
  },
});

const tickWith = async (collected: Result<SignedInSummary, StepError>, { at = NOW, setting = ON, texts = {}, fail }: Seed = {}): Promise<Ran> => {
  const text = typeof setting === 'string' ? setting : JSON.stringify(setting);
  const settings: Readonly<Record<string, string>> = text === '' ? {} : { [`${HOME}/background.json`]: text };
  const disk = createDiskFake({ texts: { ...settings, ...texts }, ...(fail !== undefined && { fail }) });
  const time = { now: Date.parse(at) };
  const clock = { now: () => new Date(time.now) };
  const asked: boolean[] = [];
  const during: { log: string | undefined } = { log: undefined };
  const logger = createLoggerFake();
  const deps = { files: withFolders(disk), clock, logger, home: HOME, store: STORE, computerZone: 'Europe/Paris' };
  const alone = createAlone({ ...deps, folders: disk.folders, processes: createProcessesFake({}, { running: [7, 8] }), pid: 7, name: 'background', step: 'background' });
  const collect = async (isComplete: boolean): Promise<Result<SignedInSummary, StepError>> => {
    asked.push(isComplete);
    during.log = disk.texts.get(LOG);
    time.now += 20_000;
    return collected;
  };
  const summary = await createBackgroundTick({ ...deps, alone, collect })();
  const log = disk.texts.get(LOG);
  return { summary: summary.ok ? summary.value : summary.error.cause, disk, asked, log: log === undefined ? undefined : JSON.parse(log), during: during.log, logged: logger.calls };
};

const lastComplete = (at: string): Seed => ({ texts: { [LAST]: JSON.stringify({ at }) } });
const lockOf = (pid: number): Seed => ({ texts: { [LOCK]: JSON.stringify({ pid, at: NOW }) } });
const logWith = (run: object, more: Readonly<Record<string, string>> = {}): Seed => ({ texts: { [LOG]: JSON.stringify({ lastGood: null, runs: [run] }), ...more } });
const lastRunAt = (at: string): Readonly<Record<string, string>> => ({ [LAST]: JSON.stringify({ last_run: at }) });

describe('one start of the background update', () => {
  it.each<[TickSummary['result'], Seed]>([
    ['off', { setting: '' }],
    ['off', { setting: '{"isOn": tr' }],
    ['off', { setting: { ...ON, isOn: false } }],
  ])('says "%s" and writes nothing', async (result, seed) => {
    const { summary, disk, asked } = await tickWith(summaryOf(), seed);

    expect(summary).toEqual({ result });
    expect(asked).toEqual([]);
    expect(disk.texts.keys().toArray()).toEqual(seed.setting === '' ? [] : [`${HOME}/background.json`]);
  });

  it.each<[TickSummary['result'], Seed]>([
    ['paused', { setting: { ...ON, pausedUntil: '2026-12-08' } }],
    ['outside-hours', { at: '2026-12-07T05:59:00.000Z' }],
    ['outside-hours', { at: '2026-12-08T09:00:00.000Z' }],
  ])('says "%s" and writes only the time of its start: so the plan knows that the job works', async (result, seed) => {
    const { summary, disk, asked } = await tickWith(summaryOf(), seed);

    expect(summary).toEqual({ result });
    expect(asked).toEqual([]);
    expect(disk.texts.keys().toArray()).toEqual([`${HOME}/background.json`, START]);
    expect(JSON.parse(disk.texts.get(START) ?? '')).toEqual({ at: seed.at ?? NOW });
  });

  it('asks for no lock when there is nothing to do: the folder can be one where the owner never said yes', async () => {
    const { summary } = await tickWith(summaryOf(), { setting: '', fail: { claim: LOCK } });

    expect(summary).toEqual({ result: 'off' });
  });

  it('writes that it started before it asks Microsoft, so that an update that was stopped leaves a sign', async () => {
    const { during = '', logged } = await tickWith(failedWith('exit code 1: no answer'));

    expect(JSON.parse(during)).toEqual({ lastGood: null, runs: [{ at: NOW, result: 'started' }] });
    expect(logged).toEqual([{ level: 'info', event: 'background.done', meta: { result: 'failed', kind: undefined, cause: 'other', seconds: 20 } }]);
  });

  it('has the hours in the zone of the profile', async () => {
    const { summary } = await tickWith(summaryOf(), { texts: { [`${HOME}/memory/profile.md`]: 'Time zone: Asia/Tokyo\n' } });

    expect(summary).toEqual({ result: 'outside-hours' });
  });

  it('updates each source when the last complete update is two hours old or not known, and else asks for the small fetch', async () => {
    const runs = [
      await tickWith(summaryOf()),
      await tickWith(summaryOf(), lastComplete('2026-12-07T07:00:00.000Z')),
      await tickWith(summaryOf(), lastComplete('2026-12-07T08:00:00.000Z')),
    ];
    expect(runs.map(({ asked }) => asked)).toEqual([[true], [true], [false]]);
  });

  it('keeps the time, the kind and the result in its log, and gives its lock free', async () => {
    const [small, complete] = [await tickWith(summaryOf({ restAsOf: '2026-12-07T08:00:00.000Z' })), await tickWith(summaryOf())];

    expect(small.summary).toEqual({ result: 'done', kind: 'small' });
    expect(small.log).toEqual({ lastGood: NOW, runs: [{ at: NOW, result: 'done', kind: 'small', seconds: 20 }] });
    expect(complete.summary).toEqual({ result: 'done', kind: 'complete' });
    expect(small.disk.texts.has(LOCK)).toBe(false);
  });

  it('writes no name of a source into its log: only words of its own', async () => {
    const { summary, log } = await tickWith(failedWith('exit code 1: failed at Teams/Northwind: HTTP 429 for /teams/Northwind'));

    const reason = 'Microsoft is busy. Ask Marcel tries again by itself.';
    expect(summary).toEqual({ result: 'failed', cause: 'other', reason });
    expect(log).toEqual({ lastGood: null, runs: [{ at: NOW, result: 'failed', cause: 'other', reason, seconds: 20, isSignedIn: true }] });
    const stopped = await tickWith(err({ step: 'collect', cause: 'io', message: 'ENOSPC in Teams/Northwind' }));
    expect(stopped.summary).toEqual({ result: 'failed', cause: 'other', reason: 'your disk is full. Make some space.' });
    expect(stopped.log?.runs).toMatchObject([{ result: 'failed', cause: 'other' }]);
  });

  it('finds the reason behind the exit code of the program, and says so when it does not know it', async () => {
    const known = await tickWith(failedWith('exit code 12: another list has the folder of "Offers"'));
    const unknown = await tickWith(summaryOf({ ok: false }));

    expect(known.summary).toMatchObject({ reason: 'another one has the same name. Give one of them a new name.' });
    expect(unknown.summary).toMatchObject({ reason: 'Ask Marcel does not know why. If this line stays for some days, ask for help.' });
  });

  it('says so when there is no copy yet', async () => {
    const { summary } = await tickWith(failedWith('the store is not set up: run store-setup first'));

    expect(summary).toMatchObject({ result: 'failed', reason: 'there is no copy yet. Say "first Ask Marcel run".' });
  });

  it('says that the store was busy, and that is no failure', async () => {
    const { summary, log } = await tickWith(summaryOf({ ok: false, storeBusy: true }));

    expect(summary).toEqual({ result: 'busy' });
    expect(log?.runs).toEqual([{ at: NOW, result: 'busy', seconds: 20 }]);
  });

  it('goes on when its log cannot be written', async () => {
    const { summary } = await tickWith(summaryOf(), { fail: { write: LOG } });

    expect(summary).toEqual({ result: 'done', kind: 'complete' });
  });
});

describe('a start of the background update next to other work', () => {
  it('steps aside while a plan is made', async () => {
    const { summary, asked, disk } = await tickWith(summaryOf(), { texts: { [`${HOME}/open-plan.json`]: JSON.stringify({ at: '2026-12-07T08:30:00.000Z' }) } });

    expect([summary, asked]).toEqual([{ result: 'plan-open' }, []]);
    expect(disk.texts.has(LOG)).toBe(false);
  });

  it('is busy while another one works, and takes the lock of one that is gone', async () => {
    const [held, left] = [await tickWith(summaryOf(), lockOf(8)), await tickWith(summaryOf(), lockOf(999))];

    expect([held.summary, held.asked]).toEqual([{ result: 'busy' }, []]);
    expect([left.summary, left.asked]).toEqual([{ result: 'done', kind: 'complete' }, [true]]);
  });

  it('names a lock that cannot be made', async () => {
    const { summary, asked } = await tickWith(summaryOf(), { fail: { claim: LOCK } });

    expect([summary, asked]).toEqual(['failed', []]);
  });

  it('looks at the answer of the owner again when it has the lock', async () => {
    const files = createDiskFake({ texts: { [`${HOME}/background.json`]: JSON.stringify(ON) } });
    const deps = { files: files.files, clock: { now: () => new Date(NOW) }, logger: createLoggerFake(), home: HOME, store: STORE, computerZone: 'UTC' };
    const tick = createBackgroundTick({
      ...deps,
      alone: async (work) => {
        await files.files.writeText(`${HOME}/background.json`, JSON.stringify({ ...ON, isOn: false }));
        return work();
      },
      collect: async () => summaryOf({ ok: false }),
    });

    expect(await tick()).toEqual(ok({ result: 'off' }));
  });
});

describe('a sign-in that needs the owner', () => {
  const signIn: SignInCheck = { status: 'needs-owner', reason: 'Microsoft asks for the password of kim@northwind.example.' };
  const FAILED = { at: '2026-12-07T07:00:00.000Z', result: 'failed', cause: 'sign-in', reason: 'x', seconds: 60 };

  it('is named with words of its own, for the sign-in and for a missing browser', async () => {
    const [person, browser] = [await tickWith(failedWith('no sign-in', signIn)), await tickWith(failedWith('no sign-in', { status: 'needs-browser', reason: 'x' }))];

    expect(person.log?.runs).toEqual([{ at: NOW, result: 'failed', cause: 'sign-in', reason: 'Microsoft wants you to sign in again. Say "Ask Marcel, sign in".', seconds: 20 }]);
    expect(browser.log?.runs).toMatchObject([{ cause: 'browser', reason: 'Ask Marcel finds no browser to sign in. Say "Ask Marcel, sign in".' }]);
  });

  it('is no failure while the old sign-in still works', async () => {
    const { summary } = await tickWith(summaryOf({ signIn }));

    expect(summary).toEqual({ result: 'done', kind: 'complete' });
  });

  it('is tried again after four hours, not each half hour: a try can open a window', async () => {
    const at = async (time: string, run: object = FAILED): Promise<TickSummary | string> => {
      const { summary } = await tickWith(summaryOf(), { at: time, ...logWith(run) });
      return summary;
    };

    expect(await at(FAILED.at)).toEqual({ result: 'needs-owner' });
    expect(await at('2026-12-07T10:59:59.999Z')).toEqual({ result: 'needs-owner' });
    expect(await at('2026-12-07T10:59:59.999Z', { ...FAILED, cause: 'browser' })).toEqual({ result: 'needs-owner' });
    expect(await at('2026-12-07T11:00:00.000Z')).toMatchObject({ result: 'done' });
    // Another reason passes by itself, and a time in the future is of another clock.
    expect(await at(NOW, { ...FAILED, cause: 'other' })).toMatchObject({ result: 'done' });
    expect(await at(NOW, { ...FAILED, at: '2026-12-07T09:00:00.001Z' })).toMatchObject({ result: 'done' });
  });

  // The start at this time, after the failure and these other starts.
  const resultAt = async (time: string, ...runs: ReadonlyArray<object>): Promise<unknown> => {
    const { summary } = await tickWith(summaryOf(), { at: time, texts: { [LOG]: JSON.stringify({ lastGood: null, runs: [FAILED, ...runs] }) } });
    return summary;
  };

  it('is held back for four hours from the last try, also when that one was stopped or ended in another way', async () => {
    const [at, NEXT] = ['2026-12-07T08:00:00.000Z', '2026-12-07T08:30:00.000Z'];
    const later = [
      { at, result: 'started' },
      { at, result: 'failed', cause: 'other', reason: 'x', seconds: 20 },
    ];
    for (const run of later) {
      expect(await resultAt('2026-12-07T11:59:59.999Z', run)).toEqual({ result: 'needs-owner' });
      expect(await resultAt('2026-12-07T12:00:00.000Z', run)).toMatchObject({ result: 'done' });
    }
    expect(await resultAt(NOW, { at, result: 'failed', cause: 'other', reason: 'x', seconds: 20, isSignedIn: true })).toMatchObject({ result: 'done' });
    expect(await resultAt('2026-12-07T11:00:00.000Z', { at: NEXT, result: 'busy' })).toMatchObject({ result: 'done' });
    expect(await resultAt(NOW, { at, result: 'done' })).toMatchObject({ result: 'done' });
  });

  it('is over when a plan updated the copy, also when a start after that failed, and not by that start itself', async () => {
    const other = { at: '2026-12-07T08:30:00.000Z', result: 'failed', cause: 'other', reason: 'x', seconds: 20 };
    const resultWith = async (lastRun: string): Promise<unknown> => {
      const { summary } = await tickWith(summaryOf(), { texts: { [LOG]: JSON.stringify({ lastGood: null, runs: [FAILED, other] }), ...lastRunAt(lastRun) } });
      return summary;
    };

    expect(await resultWith('2026-12-07T06:59:59.999Z')).toEqual({ result: 'needs-owner' });
    expect(await resultWith('2026-12-07T08:00:00.000Z')).toMatchObject({ result: 'done' });
    expect(await resultWith('2026-12-07T08:30:00.000Z')).toEqual({ result: 'needs-owner' });
    expect(await resultWith('2026-12-07T08:30:21.000Z')).toEqual({ result: 'needs-owner' });
    expect(await resultWith('2026-12-07T08:30:21.001Z')).toMatchObject({ result: 'done' });
  });

  it('is tried again at once when another update worked since, or when the owner switched it on again', async () => {
    const [own, other] = [
      await tickWith(summaryOf(), logWith(FAILED, lastRunAt('2026-12-07T07:01:01.000Z'))),
      await tickWith(summaryOf(), logWith(FAILED, lastRunAt('2026-12-07T07:01:01.001Z'))),
    ];
    const again = await tickWith(summaryOf(), { ...logWith(FAILED), setting: { ...ON, since: '2026-12-07T08:00:00.000Z' } });

    expect(own.summary).toEqual({ result: 'needs-owner' });
    expect([other.summary, again.summary]).toMatchObject([{ result: 'done' }, { result: 'done' }]);
  });
});

describe('an update that ended well', () => {
  const SOURCES = { Mailbox: ['mailbox', 'Mailbox'], Chats: ['chats', 'Chats'], 'Teams/Northwind': ['team', 'Northwind'] } as const;
  type Folder = keyof typeof SOURCES;
  const failing = (folder: Folder): string => {
    const [kind, source] = SOURCES[folder];
    return JSON.stringify({ version: 1, source_kind: kind, source, list: 'failed', item: source, message: 'failed at list: connect ECONNREFUSED /teams/Northwind' });
  };
  // The store keeps the three sources, and these ones failed as a whole in the run that started at `ranAt`.
  const after = async (
    rows: ReadonlyArray<string>,
    isSmall: boolean,
    { ranAt = NOW, signIn = OK, more = {} }: { readonly ranAt?: string; readonly signIn?: SignInCheck; readonly more?: Readonly<Record<string, string>> } = {}
  ): Promise<Ran> => {
    const states = Object.entries(SOURCES).map(([folder, [kind, name]]) => [`${STORE}/${folder}/.sync-state.json`, JSON.stringify({ source: { kind, name } })]);
    const problems = { [`${STORE}/_runs/${ranAt.replaceAll(':', '-')}/problems.jsonl`]: rows.join('\n') };
    const texts = { ...Object.fromEntries(states), ...problems, ...lastRunAt(ranAt), ...more };
    return tickWith(summaryOf({ signIn, ...(isSmall && { restAsOf: '2026-12-07T08:00:00.000Z' }) }), { texts });
  };
  const all: ReadonlyArray<string> = [failing('Mailbox'), failing('Chats'), failing('Teams/Northwind')];
  const NOTHING = { result: 'failed', cause: 'other', reason: 'there was no network. Ask Marcel tries again by itself.' } as const;

  it('and read nothing is a failure, in words of its own', async () => {
    const [complete, small] = [await after(all, false), await after(all.slice(0, 2), true)];

    expect([complete.summary, small.summary]).toEqual([NOTHING, NOTHING]);
    expect(complete.log).toEqual({ lastGood: null, runs: [{ at: NOW, ...NOTHING, seconds: 20, isSignedIn: true }] });
    const person = await after(all, false, { signIn: { status: 'needs-owner', reason: 'x' } });
    expect(person.summary).toMatchObject({ result: 'failed', cause: 'sign-in' });
  });

  it('is good when one source works, and when nobody knows the problems of this run', async () => {
    const oneItem = JSON.stringify({ version: 1, source_kind: 'mailbox', source: 'Mailbox', list: 'failed', item: 'offer.pdf', message: 'busy' });
    const done = [
      await after(all.slice(0, 2), false),
      await after(all.slice(1), true),
      await after([oneItem, ...all.slice(1)], true),
      await after([], false),
      await after(all, false, { ranAt: '2026-12-07T08:59:59.999Z' }),
    ];

    expect(done.map(({ summary }) => summary)).toEqual([
      { result: 'done', kind: 'complete' },
      { result: 'done', kind: 'small' },
      { result: 'done', kind: 'small' },
      { result: 'done', kind: 'complete' },
      { result: 'done', kind: 'complete' },
    ]);
  });

  it('and read nothing is known also with the people directory in the copy, which no update asks for', async () => {
    const people = { [`${STORE}/People/.sync-state.json`]: JSON.stringify({ source: { kind: 'people', name: 'People' } }) };
    const [nothing, alone] = [await after(all, false, { more: people }), await tickWith(summaryOf(), { texts: { ...people, ...lastRunAt(NOW) } })];

    expect(nothing.summary).toEqual(NOTHING);
    expect(alone.summary).toEqual({ result: 'done', kind: 'complete' });
  });

  // What the next start asks for, after a complete update with these problems.
  const askedAfter = async (rows: ReadonlyArray<string>): Promise<ReadonlyArray<boolean>> => {
    const before = '2026-12-07T08:30:00.000Z';
    const { asked } = await after(rows, true, { ranAt: before, more: { [LAST]: JSON.stringify({ at: before, last_run: before }) } });
    return asked;
  };

  it('is followed by a complete one when the last complete one read nothing, and not when one source worked', async () => {
    expect([await askedAfter(all), await askedAfter(all.slice(1)), await askedAfter(all.slice(0, 2)), await askedAfter([])]).toEqual([[true], [false], [false], [false]]);
  });

  it('is no sign that the owner signed in when a plan read nothing', async () => {
    const more = { [LOG]: JSON.stringify({ lastGood: null, runs: [{ at: '2026-12-07T07:00:00.000Z', result: 'failed', cause: 'sign-in', reason: 'x', seconds: 60 }] }) };
    const [nothing, some] = [await after(all, false, { ranAt: '2026-12-07T08:00:00.000Z', more }), await after(all.slice(1), false, { ranAt: '2026-12-07T08:00:00.000Z', more })];

    expect([nothing.summary, some.asked]).toEqual([{ result: 'needs-owner' }, [true]]);
    // The plan asked for mail, calendar, chats and tasks only: the team says nothing of it.
    const complete = JSON.stringify({ at: '2026-12-07T06:30:00.000Z', last_run: '2026-12-07T08:00:00.000Z' });
    const small = await after(all.slice(0, 2), true, { ranAt: '2026-12-07T08:00:00.000Z', more: { ...more, [LAST]: complete } });
    expect(small.summary).toEqual({ result: 'needs-owner' });
    const whole = JSON.stringify({ at: '2026-12-07T08:00:00.000Z', last_run: '2026-12-07T08:00:00.000Z' });
    const good = await after(all.slice(0, 2), true, { ranAt: '2026-12-07T08:00:00.000Z', more: { ...more, [LAST]: whole } });
    expect(good.asked).toEqual([false]);
  });

  it('is good when a small one had nothing to ask for', async () => {
    const texts = { [`${STORE}/Teams/Northwind/.sync-state.json`]: JSON.stringify({ source: { kind: 'team', name: 'Northwind' } }), ...lastRunAt(NOW) };
    const { summary } = await tickWith(summaryOf({ restAsOf: NOW }), { texts });

    expect(summary).toEqual({ result: 'done', kind: 'small' });
  });
});
