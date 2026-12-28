import { describe, expect, it } from 'bun:test';
import type { Background } from './background.ts';
import { daysOf, isClockTime, isCompleteDue, isDay, momentOf, parseBackground } from './background.ts';

const ON: Background = { isOn: true, since: '2026-12-01T08:00:00.000Z', days: ['mon', 'tue', 'wed', 'thu', 'fri'], from: '07:00', to: '17:00', pausedUntil: null };
// Monday 7 December 2026. Paris is one hour before UTC.
const at = (time: string, background: Background | undefined = ON): string => momentOf(background, new Date(time), 'Europe/Paris');

describe('the days and the hours of the background update', () => {
  it.each<[string, ReadonlyArray<string> | undefined]>([
    ['mon-fri', ['mon', 'tue', 'wed', 'thu', 'fri']],
    ['Sun-Thu', ['mon', 'tue', 'wed', 'thu', 'sun']],
    ['fri,mon-tue,mon', ['mon', 'tue', 'fri']],
    ['sat', ['sat']],
    ['mon-sun', ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']],
    ['', undefined],
    ['mon-', undefined],
    ['mon-tue-wed', undefined],
    ['mon,holiday', undefined],
    ['monday', undefined],
  ])('"%s" is read, or refused when it is not clear', (text, days) => {
    expect(daysOf(text)).toEqual(days);
  });

  it('a time is hours and minutes, and a day is one of the calendar', () => {
    expect(['07:00', '23:59', '00:00'].filter((text) => !isClockTime(text))).toEqual([]);
    expect(['7:00', '24:00', '07:60', '07:00:00', 'x07:00'].filter((text) => isClockTime(text))).toEqual([]);
    expect(['2026-12-14', '2028-02-29'].filter((text) => !isDay(text))).toEqual([]);
    expect(['2026-02-30', '2026-13-01', '14.12.2026', '2026-12-14T08:00:00Z', ''].filter((text) => isDay(text))).toEqual([]);
  });

  it('it works from the first to the last minute of the hours, on the working days, in the zone of the owner', () => {
    expect([at('2026-12-07T05:59:59Z'), at('2026-12-07T06:00:00Z'), at('2026-12-07T16:00:59Z'), at('2026-12-07T16:01:00Z')]).toEqual([
      'outside-hours',
      'due',
      'due',
      'outside-hours',
    ]);
    // Saturday, and Sunday 23:30 UTC, which is Monday in Paris but not yet a time of work.
    expect([at('2026-12-05T10:00:00Z'), at('2026-12-06T23:30:00Z')]).toEqual(['outside-hours', 'outside-hours']);
  });

  it('it is off with no yes and after a no, and a pause ends at the start of its day', () => {
    expect(momentOf(undefined, new Date('2026-12-07T10:00:00Z'), 'UTC')).toBe('off');
    expect(at('2026-12-07T10:00:00Z', { ...ON, isOn: false })).toBe('off');
    const paused = { ...ON, pausedUntil: '2026-12-08' };
    expect([at('2026-12-07T10:00:00Z', paused), at('2026-12-08T06:00:00Z', paused)]).toEqual(['paused', 'due']);
  });
});

it('a complete update is due after two hours, with some minutes less for a start that comes early, and when the last one is not known', () => {
  const now = new Date('2026-12-07T10:00:00.000Z');
  const dueAfter = (time: string | undefined): boolean => isCompleteDue(time, now);

  expect([dueAfter('2026-12-07T08:10:00.000Z'), dueAfter('2026-12-07T08:00:05.000Z'), dueAfter(undefined), dueAfter('2026-12-07T10:00:00.001Z')]).toEqual([true, true, true, true]);
  expect([dueAfter('2026-12-07T08:10:00.001Z'), dueAfter('2026-12-07T10:00:00.000Z')]).toEqual([false, false]);
});

describe('the file with the answer of the owner', () => {
  it('keeps each field, and a file with a field of another kind says nothing', () => {
    expect(parseBackground(JSON.stringify(ON))).toEqual(ON);
    expect(parseBackground(JSON.stringify({ ...ON, pausedUntil: '2026-12-14' }))?.pausedUntil).toBe('2026-12-14');
    expect(parseBackground(JSON.stringify({ ...ON, pausedUntil: 4, days: ['mon', 1] }))).toEqual({ ...ON, days: ['mon'] });
    const damaged = [{ isOn: 'yes' }, { since: 'today' }, { days: 'mon' }, { from: 7 }, { to: null }];
    expect(damaged.map((field) => parseBackground(JSON.stringify({ ...ON, ...field }))).filter((one) => one !== undefined)).toEqual([]);
    expect(parseBackground('{"isOn": tr')).toBeUndefined();
  });

  it('says that the computer has a job for it only with a clear yes', () => {
    expect(parseBackground(JSON.stringify({ ...ON, hasJob: true }))).toEqual({ ...ON, hasJob: true });
    expect(parseBackground(JSON.stringify({ ...ON, hasJob: 'yes' }))).toEqual(ON);
  });
});
