import { describe, expect, it } from 'bun:test';
import type { BackgroundRun } from './background-log.ts';
import { isWindowHeld } from './background-log.ts';

const [SINCE, NOW] = ['2026-12-01T08:00:00.000Z', '2026-12-07T12:00:00.000Z'];
const MINUTE = 60_000;
type Kind = 'done' | 'failed' | 'busy';
// A run so many minutes before now.
const run = (minutes: number, result: Kind): BackgroundRun => ({ at: new Date(Date.parse(NOW) - minutes * MINUTE).toISOString(), result });
const windowAt = (minutes: number): BackgroundRun => ({ ...run(minutes, 'done'), hadWindow: true });
const windowOf = (at: string): BackgroundRun => ({ at, result: 'failed', hadWindow: true });
const isHeld = (...runs: ReadonlyArray<BackgroundRun>): boolean => isWindowHeld({ lastGood: null, runs }, SINCE, new Date(NOW));

describe('the next window of the sign-in, after windows that brought nothing', () => {
  it('waits after two of them, for 8 hours from the last one', () => {
    expect(isHeld(windowAt(60), windowAt(30))).toBe(true);
    expect(isHeld(windowAt(500), windowAt(479))).toBe(true);
    expect(isHeld(windowAt(500), windowAt(480))).toBe(false);
  });

  it('does not wait after one, or with none', () => {
    expect(isHeld()).toBe(false);
    expect(isHeld(windowAt(30))).toBe(false);
    expect(isHeld(run(60, 'failed'), windowAt(30))).toBe(false);
  });

  it('does not wait for one of the day before when the update worked since: that was another sign-in', () => {
    expect(isHeld(windowAt(1229), run(60, 'done'), windowAt(30))).toBe(true);
    expect(isHeld(windowAt(1230), run(60, 'done'), windowAt(30))).toBe(false);
  });

  it('waits when the update did not work since the one of the day before, and a busy start says nothing of it', () => {
    expect(isHeld(windowAt(1500), run(60, 'failed'), windowAt(30))).toBe(true);
    expect(isHeld(windowAt(1500), run(60, 'failed'), run(45, 'busy'), windowAt(30))).toBe(true);
    expect(isHeld(windowAt(1500), run(60, 'done'), run(45, 'busy'), windowAt(30))).toBe(false);
    expect(isHeld(run(1530, 'failed'), windowAt(1500), run(60, 'done'), windowAt(30))).toBe(false);
  });

  it('counts none from before the owner switched the update on, and none of another clock', () => {
    const early = new Date('2026-12-01T09:00:00.000Z');

    expect(isWindowHeld({ lastGood: null, runs: [windowOf(SINCE), windowOf('2026-12-01T08:30:00.000Z')] }, SINCE, early)).toBe(true);
    expect(isWindowHeld({ lastGood: null, runs: [windowOf('2026-12-01T07:59:59.999Z'), windowOf('2026-12-01T08:30:00.000Z')] }, SINCE, early)).toBe(false);
    expect(isHeld(windowAt(30), windowAt(0))).toBe(true);
    expect(isHeld(windowAt(30), windowAt(-1))).toBe(false);
  });
});
