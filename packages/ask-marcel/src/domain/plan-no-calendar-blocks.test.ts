import { expect, it } from 'bun:test';
import { renderPlan } from './plan-view.ts';

const block = (start: string): { readonly start: string; readonly end: null; readonly type: string; readonly text: string } => ({
  start,
  end: null,
  type: 'Focus',
  text: 'Do it.',
});

it('with no calendar in the copy, the blocks of today and of a later day stay, under the words that say so', () => {
  const plan = renderPlan({
    now: new Date('2027-01-11T01:00:00.000Z'),
    zone: { zone: 'Asia/Shanghai', source: 'profile', note: null },
    weekStart: '2027-01-11',
    made: null,
    version: '1.1.0',
    sources: [],
    noAccess: null,
    cleanUp: { kind: 'missing' },
    receipt: null,
    items: [],
    meetings: [],
    firstCopy: { awaited: [], refused: [], arrived: [], noCalendar: 'absent' },
    text: {
      summary: '',
      needToKnow: [],
      doneSinceLastPlan: [],
      learned: [],
      fyi: [],
      rows: [block('2027-01-11T02:00:00Z'), block('2027-01-12T02:00:00Z')],
      meetingNotes: {},
      sections: [],
      noAccessNew: null,
      cleanUp: null,
    },
    pastDays: [],
    notes: null,
  });
  const words = 'Your calendar is not in the copy.';

  expect(plan).toContain(`${words}\n\n| Time | Type | Action |\n|---|---|---|\n| 10:00 | Focus | Do it. |`);
  expect(plan).toContain(`${words}\n\n| Day | Time | Type | Meeting |\n|---|---|---|---|\n| Tuesday 2027-01-12 | 10:00 | Focus | Do it. |`);
});
