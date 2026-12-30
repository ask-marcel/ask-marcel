import { describe, expect, it } from 'bun:test';
import type { Background } from './background.ts';
import { isUnused, lastUseText, latestUse, parseLastUse, restedNotice } from './unused.ts';

const ON: Background = { isOn: true, since: '2026-11-02T08:00:00.000Z', days: ['mon'], from: '07:00', to: '17:00', pausedUntil: null };
const USED = '2026-12-01T09:00:00.000Z';
const [BEFORE, AFTER] = [new Date('2026-12-15T08:59:59.999Z'), new Date('2026-12-15T09:00:00.000Z')];

describe('14 days in which nobody used Ask Marcel', () => {
  it('are over to the millisecond after the last use', () => {
    expect(isUnused(USED, [ON], BEFORE)).toBe(false);
    expect(isUnused(USED, [ON], AFTER)).toBe(true);
  });

  it('begin with the yes to the update, when that came later', () => {
    const later = { ...ON, since: '2026-12-02T09:00:00.000Z' };
    expect(isUnused(USED, [later, ON], AFTER)).toBe(false);
    expect(isUnused(USED, [later, ON], new Date('2026-12-16T09:00:00.000Z'))).toBe(true);
  });

  it('begin after the end of a pause', () => {
    const paused = { ...ON, pausedUntil: '2026-12-20' };
    expect(isUnused(USED, [ON, paused], new Date('2027-01-03T23:59:59.999Z'))).toBe(false);
    expect(isUnused(USED, [ON, paused], new Date('2027-01-04T00:00:00.000Z'))).toBe(true);
  });

  it('do not wait for a yes in the future, but for the end of a pause', () => {
    const wrongClock = { ...ON, since: '2099-01-01T00:00:00.000Z' };
    expect(isUnused(USED, [wrongClock], BEFORE)).toBe(false);
    expect(isUnused(USED, [wrongClock], AFTER)).toBe(true);
    expect(isUnused(USED, [{ ...wrongClock, pausedUntil: '2027-01-10' }], AFTER)).toBe(false);
  });

  it('count from the latest good time of all files', () => {
    const times = ['2026-12-03T09:00:00.000Z', '2026-12-05T09:00:00.000Z', USED, '2099-01-01T00:00:00.000Z'];
    const texts = [...times.map((at) => lastUseText(at)), 'no text'];
    const now = AFTER.toISOString();
    expect(latestUse(texts, AFTER)).toBe('2026-12-05T09:00:00.000Z');
    expect(latestUse([lastUseText(now)], AFTER)).toBe(now);
    expect(latestUse(['no text'], AFTER)).toBeUndefined();
  });
});

it('the time of the last use comes back as it was written, and a damaged file has none', () => {
  expect(parseLastUse(lastUseText(USED))).toBe(USED);
  expect(lastUseText(USED)).toEndWith('}\n');
  expect(parseLastUse('{"at":"soon"}')).toBeUndefined();
});

it('the notice names the day and the place of the question', () => {
  expect(restedNotice('2026-12-15')).toStartWith('The background update switched itself off on 2026-12-15, because nobody used Ask Marcel for 14 days.');
});
