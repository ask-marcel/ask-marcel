import { describe, expect, it } from 'bun:test';
import type { Background } from './background.ts';
import type { BackgroundLog, BackgroundRun } from './background-log.ts';
import { backgroundLogText, NO_LOG, parseBackgroundLog, stoppedWords, withRun } from './background-log.ts';

const ON: Background = { isOn: true, since: '2026-12-01T08:00:00.000Z', days: ['mon'], from: '07:00', to: '17:00', pausedUntil: null };
const NOW = new Date('2026-12-07T10:00:00.000Z');
const run = (time: string, result: BackgroundRun['result'], more: Partial<BackgroundRun> = {}): BackgroundRun => ({ at: `2026-12-07T${time}:00.000Z`, result, ...more });
const SIGN_IN = { cause: 'sign-in', reason: 'Microsoft wants you to sign in again.' } as const;
const BUSY = { cause: 'other', reason: 'Microsoft is busy.' } as const;
const logOf = (...runs: ReadonlyArray<BackgroundRun>): BackgroundLog => runs.reduce((log, one) => withRun(log, one), NO_LOG);
const wordsOf = (log: BackgroundLog, background: Background | undefined = ON, now = NOW): string | undefined => stoppedWords(background, log, { now, zone: 'Europe/Paris' });
const after = (...runs: ReadonlyArray<BackgroundRun>): string | undefined => wordsOf(logOf(...runs));

describe('the log of the background update', () => {
  it('is read as it was written', () => {
    const log = logOf(run('07:30', 'done', { kind: 'small', seconds: 20 }), run('08:00', 'failed', SIGN_IN));

    expect(parseBackgroundLog(backgroundLogText(log))).toEqual(log);
  });
});

describe('the line on a background update that stopped working', () => {
  it('comes after one time when only the owner can help, and names the last good update', () => {
    const log = logOf(run('07:30', 'done'), run('08:00', 'failed', SIGN_IN));

    expect(wordsOf(log)).toBe('The background update has not worked since 08:30: Microsoft wants you to sign in again.');
    expect(wordsOf(log, ON, new Date('2026-12-08T10:00:00.000Z'))).toContain('since Monday 08:30:');
    expect(wordsOf(log, ON, new Date('2026-12-13T07:29:59.999Z'))).toContain('since Monday 08:30:');
    expect(wordsOf(log, ON, new Date('2026-12-13T07:30:00.000Z'))).toContain('since 2026-12-07 08:30:');
    const noBrowser = logOf(run('08:00', 'failed', { cause: 'browser', reason: 'No browser.' }));
    expect(wordsOf(noBrowser)).toBe('The background update has not worked since 2026-12-01 09:00: No browser.');
  });

  it('comes after three times for a reason that can pass by itself, and a good update ends it', () => {
    const [one, two, three] = [run('08:00', 'failed', BUSY), run('08:30', 'failed', BUSY), run('09:00', 'failed', BUSY)];

    expect(after(one, two)).toBeUndefined();
    expect(after(one, run('08:15', 'busy'), two)).toBeUndefined();
    expect(after(one, two, three)).toContain(': Microsoft is busy.');
    expect(after(one, two, run('08:45', 'done'), three)).toBeUndefined();
  });

  it('counts an update that was stopped, but not the last one: it can still work', () => {
    const [one, two, three] = [run('08:00', 'started'), run('08:30', 'started'), run('09:00', 'started')];

    expect(after(one, two, three)).toBeUndefined();
    expect(after(one, two, three, run('09:30', 'started'))).toBe('The background update has not worked since 2026-12-01 09:00: the last updates were stopped before their end.');
  });

  it('names the sign-in until an update works, whatever fails after it', () => {
    const [signIn, other, killed] = [run('08:00', 'failed', SIGN_IN), run('08:30', 'failed', BUSY), run('08:45', 'started')];

    expect(after(signIn, other)).toContain(': Microsoft wants you to sign in again.');
    expect(after(signIn, killed, run('09:00', 'started'))).toContain(': Microsoft wants you to sign in again.');
    expect(after(signIn, other, run('09:00', 'done'), run('09:30', 'failed', BUSY))).toBeUndefined();
  });

  it('names the sign-in no more when a later start found it good, and counts the other failures on', () => {
    const signedIn = { ...BUSY, isSignedIn: true } as const;
    const [signIn, one, two] = [run('08:00', 'failed', SIGN_IN), run('12:00', 'failed', signedIn), run('12:30', 'failed', signedIn)];

    expect(after(signIn, one)).toBeUndefined();
    expect(after(signIn, one, two)).toContain(': Microsoft is busy.');
    expect(after(one, two, run('13:00', 'failed', SIGN_IN))).toContain(': Microsoft wants you to sign in again.');
  });

  it('counts nothing from before a pause, and then says since when it does not work after it', () => {
    const paused = { ...ON, pausedUntil: '2026-12-07' };
    const before = [2, 3].map((day): BackgroundRun => ({ at: `2026-12-0${day}T09:00:00.000Z`, result: 'failed', ...BUSY }));
    // Midnight in Paris is 23:00 of the day before.
    const first: BackgroundRun = { at: '2026-12-06T23:00:00.000Z', result: 'failed', ...BUSY };
    const [second, third] = [run('07:00', 'failed', BUSY), run('07:30', 'failed', BUSY)];
    const atEleven = { ...first, at: '2026-12-06T22:59:59.999Z' };

    expect(wordsOf(logOf(...before, first), paused)).toBeUndefined();
    const signIn = logOf({ ...first, ...SIGN_IN, at: '2026-12-02T09:00:00.000Z' });
    expect(wordsOf(signIn, paused)).toBeUndefined();
    expect(wordsOf(logOf(...before, atEleven, second, third), paused)).toBeUndefined();
    expect(wordsOf(logOf(...before, first, second, third), paused)).toBe('The background update has not worked since 00:00: Microsoft is busy.');
    const withGood = logOf(...before, run('06:00', 'done'), second, third, run('08:00', 'failed', BUSY));
    expect(wordsOf(withGood, paused)).toContain('since 07:00:');
  });

  it('does not come when it is off, when nothing ran, and for what failed before it was switched on again', () => {
    const log = logOf(run('07:30', 'done'), run('08:00', 'failed', SIGN_IN));

    expect([wordsOf(log, { ...ON, isOn: false }), stoppedWords(undefined, log, { now: NOW, zone: 'UTC' }), wordsOf(NO_LOG)]).toEqual([undefined, undefined, undefined]);
    expect(wordsOf(log, { ...ON, since: '2026-12-07T08:00:00.001Z' })).toBeUndefined();
    expect(wordsOf(log, { ...ON, since: '2026-12-07T07:45:00.000Z' })).toContain('since 08:45:');
  });
});

describe('the log of the background updates', () => {
  it('has one entry for an update, from its start to its end, and keeps the last 40', () => {
    expect(logOf(run('08:00', 'started'), run('08:00', 'done', { kind: 'small', seconds: 20 }))).toEqual({
      lastGood: '2026-12-07T08:00:00.000Z',
      runs: [run('08:00', 'done', { kind: 'small', seconds: 20 })],
    });
    const many = Array.from({ length: 45 }, (_, minute) => run(`08:${String(minute).padStart(2, '0')}`, 'failed', BUSY));
    expect(logOf(...many).runs).toEqual(many.slice(5));
  });

  it('a damaged file, or a damaged entry, costs only itself', () => {
    const good = run('08:00', 'busy');

    expect(parseBackgroundLog('{"runs": [')).toEqual(NO_LOG);
    expect(parseBackgroundLog(JSON.stringify({ lastGood: 'x', runs: 'none' }))).toEqual(NO_LOG);
    expect(parseBackgroundLog(JSON.stringify({ lastGood: good.at, runs: [good, null, { at: 'x', result: 'done' }, { at: good.at, result: 'x' }] }))).toEqual({
      lastGood: good.at,
      runs: [good],
    });
  });
});
