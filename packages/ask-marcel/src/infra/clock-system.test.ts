import { describe, expect, it } from 'bun:test';
import { createSystemClock } from './clock-system.ts';

describe('reading the time of a run', () => {
  it('the clock gives the time of this machine', () => {
    const before = Date.now();

    const now = createSystemClock().now().getTime();

    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(Date.now());
  });
});
