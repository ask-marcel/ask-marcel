import { describe, expect, it } from 'bun:test';
import type { PluginTime } from './plugin-times.ts';
import { parsePluginTimes, pluginTimesText, restOf, restingLines } from './plugin-times.ts';

const AT = '2026-12-29T08:00:00.000Z';
const good: PluginTime = { name: 'sales-report', at: AT, good: AT, result: 'done' };
const at = (time: string): Date => new Date(`2026-12-29T${time}.000Z`);

describe('a slow plugin that rests between two runs', () => {
  it('rests until its hours are over, and tells from when its data is', () => {
    expect(restOf(6, good, undefined, at('10:00:00'))).toEqual({ name: 'sales-report', dataOf: AT, next: '2026-12-29T14:00:00.000Z', isStopped: false });
  });

  it('is asked again up to 10 minutes before its time, so that a run at a fixed hour does not miss it by a minute', () => {
    expect(restOf(6, good, undefined, at('13:49:59'))).toBeDefined();
    expect(restOf(6, good, undefined, at('13:50:00'))).toBeUndefined();
    expect(restOf(6, good, undefined, at('14:00:00'))).toBeUndefined();
  });

  it('never rests without a line for it, before its first run, and after a run that failed', () => {
    expect(restOf(undefined, good, undefined, at('10:00:00'))).toBeUndefined();
    expect(restOf(6, undefined, undefined, at('10:00:00'))).toBeUndefined();
    expect(restOf(6, { ...good, result: 'failed' }, undefined, at('10:00:00'))).toBeUndefined();
  });

  it('rests after a stop at its time limit too, with the time of its last good run or none', () => {
    const stopped: PluginTime = { ...good, good: '2026-12-29T02:00:00.000Z', result: 'stopped' };
    expect(restOf(6, stopped, undefined, at('10:00:00'))).toMatchObject({ dataOf: '2026-12-29T02:00:00.000Z', isStopped: true });
    expect(restOf(6, { ...stopped, good: null }, undefined, at('10:00:00'))).toMatchObject({ dataOf: null, isStopped: true });
  });

  it('is asked at once after a new yes of the owner, and not for a yes from before its last run', () => {
    expect(restOf(6, good, '2026-12-29T08:00:01.000Z', at('10:00:00'))).toBeUndefined();
    expect(restOf(6, good, AT, at('10:00:00'))).toBeDefined();
    expect(restOf(6, good, 'no time', at('10:00:00'))).toBeDefined();
  });

  it('is asked when the time of its last run is after now: the clock of the computer changed', () => {
    expect(restOf(6, good, undefined, at('07:59:59'))).toBeUndefined();
    expect(restOf(6, good, undefined, at('08:00:00'))).toBeDefined();
  });
});

describe('the file with the last run of each plugin', () => {
  it('gives back what was written, in the order of the names', () => {
    const early: PluginTime = { name: 'boards', at: AT, good: null, result: 'stopped' };
    expect(parsePluginTimes(pluginTimesText([good, early]))).toEqual([early, good]);
  });

  it('gives nothing for a text that is damaged, and leaves out an entry that is', () => {
    expect(parsePluginTimes('{"plugins": [')).toEqual([]);
    expect(parsePluginTimes('{"plugins": {}}')).toEqual([]);
    const damaged = [null, { ...good, name: 7 }, { ...good, at: 'yesterday' }, { ...good, good: 'yesterday' }, { ...good, result: 'maybe' }, { name: 'x' }];
    expect(parsePluginTimes(JSON.stringify({ plugins: [...damaged, good] }))).toEqual([good]);
  });
});

describe('the line of the plan on a plugin that was not asked', () => {
  const now = at('10:00:00');
  const rest = { name: 'sales-report', dataOf: AT, next: '2026-12-29T14:00:00.000Z', isStopped: false };

  it('names the plugin, the time of its data and its next time, in the zone of the owner', () => {
    expect(restingLines([rest], now, 'Asia/Singapore')).toEqual(['- Not asked again: **sales-report** (data as of 16:00, next after 22:00)']);
  });

  it('adds the day when it is another one', () => {
    const old = { ...rest, dataOf: '2026-12-28T08:00:00.000Z', next: '2026-12-30T08:00:00.000Z' };
    expect(restingLines([old], now, 'UTC')).toEqual(['- Not asked again: **sales-report** (data as of 2026-12-28 08:00, next after 2026-12-30 08:00)']);
  });

  it('says that it was stopped at its time limit, also when no complete run is known: its files can be there all the same', () => {
    expect(restingLines([{ ...rest, isStopped: true }], now, 'UTC')).toEqual([
      '- Not asked again: **sales-report** (its last run was stopped at its time limit, data as of 08:00, next after 14:00)',
    ]);
    expect(restingLines([{ ...rest, dataOf: null, isStopped: true }], now, 'UTC')).toEqual([
      '- Not asked again: **sales-report** (its last run was stopped at its time limit, no complete run known, next after 14:00)',
    ]);
    expect(restingLines([], now, 'UTC')).toEqual([]);
  });
});
