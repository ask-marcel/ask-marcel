import { describe, expect, it } from 'bun:test';
import { isOtherTime } from './zone-time.ts';

// Istanbul had summer and winter time until 2016, and has the time of Riyadh all year since then.
const isOther = (now: string): boolean => isOtherTime('Europe/Istanbul', 'Asia/Riyadh', new Date(now));

describe('two zones with another time', () => {
  it('count for the year after now, and a difference of the past does not', () => {
    expect([isOther('2016-02-01T12:00:00Z'), isOther('2016-12-01T12:00:00Z')]).toEqual([true, false]);
  });
});
