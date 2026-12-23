import { describe, expect, it } from 'bun:test';
import { isThisWeek, newNameLine, previousPlanName } from './plan-file.ts';

const WEEK = '2026-12-21';
const OLD_THIS_WEEK = 'auto-chef-plan-2026-12-21.md';

describe('a week file with the name from before the first release', () => {
  it('is the week before of a new plan, whatever name the others have: the day decides', () => {
    expect(previousPlanName(['auto-chef-plan-2026-12-14.md', 'ask-marcel-plan-2026-12-07.md'], WEEK)).toBe('auto-chef-plan-2026-12-14.md');
    expect(previousPlanName(['auto-chef-plan-2026-12-07.md', 'ask-marcel-plan-2026-12-14.md'], WEEK)).toBe('ask-marcel-plan-2026-12-14.md');
  });

  it('gives way to the file with the new name of the same week', () => {
    const names = ['ask-marcel-plan-2026-12-14.md', 'auto-chef-plan-2026-12-14.md'];

    expect(previousPlanName(names, WEEK)).toBe('ask-marcel-plan-2026-12-14.md');
    expect(previousPlanName(names.toReversed(), WEEK)).toBe('ask-marcel-plan-2026-12-14.md');
  });

  it('counts for this week too, and a file of this week with the new name, or of a later week, does not', () => {
    expect(previousPlanName(['auto-chef-plan-2026-12-14.md', OLD_THIS_WEEK], WEEK)).toBe(OLD_THIS_WEEK);
    expect(previousPlanName(['ask-marcel-plan-2026-12-21.md', 'auto-chef-plan-2026-12-28.md', 'ask-marcel-plan-2026-12-28.md'], WEEK)).toBeUndefined();
    expect([isThisWeek(OLD_THIS_WEEK, WEEK), isThisWeek('auto-chef-plan-2026-12-14.md', WEEK), isThisWeek('ask-marcel-plan-2026-12-21.md', WEEK)]).toEqual([true, false, false]);
  });

  it('gets a line that names the file where the plan goes on', () => {
    expect(newNameLine(WEEK)).toBe('This plan goes on in [ask-marcel-plan-2026-12-21.md](ask-marcel-plan-2026-12-21.md)');
  });
});
