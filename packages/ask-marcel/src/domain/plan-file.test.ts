import { describe, expect, it } from 'bun:test';
import { nextWeekLine, planFileName, planPartsOf, previousPlanName } from './plan-file.ts';

const OLD = [
  '# Plan, week of 2026-12-07',
  '',
  '- Made: 2026-12-07 09:00 · Updated: **2026-12-07 18:00**',
  '- Version: 0.1.0',
  '',
  '## Monday 2026-12-07 (plan made 09:00)',
  '',
  'A quiet day.',
  '',
  '| Time | Type | Action |',
  '|---|---|---|',
  '',
  '## Tuesday 2026-12-08 (plan made 08:00)',
  '',
  'An early run of today.',
  '',
  '## Your tasks — next days',
  '',
  'No task.',
  '',
  '## Your notes',
  '',
  'Call the bank on Friday.',
  '',
  '## My own heading',
  '',
  'More notes.',
  '',
].join('\n');

describe('the parts of the old plan file that come back', () => {
  it('the Made stamp, the days before today, and all the text after "Your notes"', () => {
    expect(planPartsOf(OLD, '2026-12-08')).toEqual({
      made: '2026-12-07 09:00',
      pastDays: ['## Monday 2026-12-07 (plan made 09:00)\n\nA quiet day.\n\n| Time | Type | Action |\n|---|---|---|'],
      notes: 'Call the bank on Friday.\n\n## My own heading\n\nMore notes.',
    });
  });

  it('a run on the next day keeps today of the old run as a past day; an earlier run of today goes', () => {
    expect(planPartsOf(OLD, '2026-12-09').pastDays).toHaveLength(2);
    expect(planPartsOf(OLD, '2026-12-08').pastDays.join('\n')).not.toContain('An early run of today.');
  });

  it('a file that the owner changed: no Made line and no notes give null, a line before the days stays out', () => {
    expect(planPartsOf('# Plan\n\nSome text.\n', '2026-12-08')).toEqual({ made: null, pastDays: [], notes: null });
    expect(planPartsOf('## Your notes\n\n', '2026-12-08').notes).toBeNull();
  });

  it('only a line that starts with "- Made:" gives the stamp; a day heading in the notes is a note, not a day', () => {
    const text = '# Plan\n\nA quote - Made: wrong · Updated: x\n- Made: right · Updated: y\n\n## Your notes\n\n## Monday 2026-12-01\n\nMy own day.\n';

    expect(planPartsOf(text, '2026-12-08')).toEqual({ made: 'right', pastDays: [], notes: '## Monday 2026-12-01\n\nMy own day.' });
  });

  it('only a full week file name counts, and the latest one wins in any order', () => {
    expect(previousPlanName(['ask-marcel-plan-2026-11-30.md', 'ask-marcel-plan-2026-11-23.md'], '2026-12-07')).toBe('ask-marcel-plan-2026-11-30.md');
    expect(previousPlanName(['old-ask-marcel-plan-2026-11-30.md', 'ask-marcel-plan-2026-11-30.md.bak'], '2026-12-07')).toBeUndefined();
  });

  it('the name of the week file, the week before it, and the pointer line to the next week', () => {
    expect(planFileName('2026-12-07')).toBe('ask-marcel-plan-2026-12-07.md');
    expect(previousPlanName(['ask-marcel-plan-2026-11-23.md', 'notes.md', 'ask-marcel-plan-2026-11-30.md', 'ask-marcel-plan-2026-12-07.md'], '2026-12-07')).toBe(
      'ask-marcel-plan-2026-11-30.md'
    );
    expect(previousPlanName(['notes.md'], '2026-12-07')).toBeUndefined();
    expect(nextWeekLine('2026-12-14')).toBe('Next week: [ask-marcel-plan-2026-12-14.md](ask-marcel-plan-2026-12-14.md)');
  });
});
