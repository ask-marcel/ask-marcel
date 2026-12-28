import { describe, expect, it } from 'bun:test';
import { parseStart, silentSince, silentWords, startText } from './background-start.ts';
import type { Background } from './background.ts';

const ZONE = 'Europe/Paris';
// Tuesday 1 December 2026, 09:00 in Paris: the hours of that day began before.
const ON: Background = { isOn: true, since: '2026-12-01T08:00:00.000Z', days: ['mon', 'tue', 'wed', 'thu', 'fri'], from: '07:00', to: '17:00', pausedUntil: null, hasJob: true };
const silent = (now: string, lastStart?: string, more: Partial<Background> = {}): string | undefined =>
  silentSince({ ...ON, ...more }, lastStart, { now: new Date(now), zone: ZONE });

describe('no start of the background update for a whole working day', () => {
  it('counts from the last start: the day must be over, and the day of the start itself was not a whole one', () => {
    const start = '2026-12-02T10:00:00.000Z';
    expect(silent('2026-12-03T16:00:00.000Z', start)).toBeUndefined();
    expect(silent('2026-12-03T16:01:00.000Z', start)).toBe(start);
  });

  it('a start just before the hours of a day makes this one a whole day without', () => {
    expect(silent('2026-12-02T16:01:00.000Z', '2026-12-02T06:00:00.000Z')).toBe('2026-12-02T06:00:00.000Z');
    expect(silent('2026-12-02T16:01:00.000Z', '2026-12-02T06:01:00.000Z')).toBeUndefined();
  });

  it('counts from the switch on when no start came since', () => {
    expect(silent('2026-12-01T20:00:00.000Z')).toBeUndefined();
    expect(silent('2026-12-02T20:00:00.000Z')).toBe(ON.since);
    expect(silent('2026-12-02T20:00:00.000Z', '2026-11-20T10:00:00.000Z')).toBe(ON.since);
  });

  it('a weekend and the days of a pause are no working days', () => {
    const friday = '2026-12-04T15:30:00.000Z';
    expect(silent('2026-12-07T07:00:00.000Z', friday)).toBeUndefined();
    expect(silent('2026-12-07T17:00:00.000Z', friday)).toBe(friday);
    expect(silent('2026-12-07T17:00:00.000Z', friday, { pausedUntil: '2026-12-08' })).toBeUndefined();
    expect(silent('2026-12-08T17:00:00.000Z', friday, { pausedUntil: '2026-12-08' })).toBe(friday);
  });

  it('finds it after many weeks too, also with one working day in the week, and over the change of the clock', () => {
    // A Saturday: the last Sunday is six days ago.
    expect(silent('2027-06-05T10:00:00.000Z', undefined, { days: ['sun'] })).toBe(ON.since);
    expect(silent('2027-03-29T15:01:00.000Z', '2027-03-26T15:00:00.000Z')).toBe('2027-03-26T15:00:00.000Z');
  });

  it('looks more than a week back: with one working day in the week, the last whole one can be seven days ago', () => {
    // A Sunday before the end of the hours.
    expect(silent('2026-12-13T10:00:00.000Z', undefined, { days: ['sun'] })).toBe(ON.since);
  });

  it('takes the day of today from the zone of the owner', () => {
    // Wednesday noon in Auckland, and still Tuesday in UTC.
    const [now, start] = [new Date('2026-12-01T23:00:00.000Z'), '2026-11-30T23:00:00.000Z'];
    expect(silentSince({ ...ON, since: start, to: '11:00' }, undefined, { now, zone: 'Pacific/Auckland' })).toBe(start);
  });

  it('looks no further back than the last start: a day of work before it does not count', () => {
    const friday = '2026-12-04T15:30:00.000Z';
    expect(silent('2026-12-06T10:00:00.000Z', friday)).toBeUndefined();
    expect(silent('2026-12-05T10:00:00.000Z', friday, { days: ['tue'] })).toBeUndefined();
  });

  it('says nothing when it is off, or when this computer has no job for it', () => {
    const now = { now: new Date('2027-01-05T10:00:00.000Z'), zone: ZONE };
    const noJob: Background = { isOn: true, since: ON.since, days: ON.days, from: ON.from, to: ON.to, pausedUntil: null };
    for (const background of [undefined, { ...ON, isOn: false }, noJob]) expect(silentSince(background, undefined, now)).toBeUndefined();
  });

  it('a clock that went back makes no line', () => {
    expect(silent('2026-11-01T10:00:00.000Z', '2026-12-02T10:00:00.000Z')).toBeUndefined();
  });
});

it('the time of a start is kept as it was, and a damaged file has none', () => {
  expect(parseStart(startText(ON.since))).toBe(ON.since);
  expect([parseStart(''), parseStart('{"at": 5}')]).toEqual([undefined, undefined]);
});

it('the line names the day and what the owner can say', () => {
  expect(silentWords(ON.since, { now: new Date('2026-12-03T10:00:00.000Z'), zone: ZONE })).toBe(
    'The background update has not started since Tuesday 09:00. Say "Ask Marcel, switch on the background update".'
  );
});
