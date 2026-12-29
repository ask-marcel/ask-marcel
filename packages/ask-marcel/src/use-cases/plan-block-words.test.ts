import { expect, it } from 'bun:test';
import type { AgendaRow } from '../domain/agenda.ts';
import { renderPlan } from '../domain/plan-view.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

// What the plan says beside a block of the agent: the words for a copy with no calendar, and the cause of a refusal.
// Monday 2027-01-11, 09:00 in Shanghai.
const NOW = '2027-01-11T01:00:00.000Z';
const NO_CALENDAR = 'Your calendar is not in the copy.';

it('a part of the plan with a meeting does not say that the calendar is not there', () => {
  const later: AgendaRow = {
    eventId: 'E1',
    start: '2027-01-13T02:00:00Z',
    end: '2027-01-13T03:00:00Z',
    subject: 'Review',
    response: 'accepted',
    cancelled: false,
    sensitivity: 'normal',
  };
  const plan = renderPlan({
    now: new Date(NOW),
    zone: { zone: 'Asia/Shanghai', source: 'profile', note: null },
    weekStart: '2027-01-11',
    made: null,
    version: '1.2.0',
    sources: [],
    noAccess: null,
    cleanUp: { kind: 'missing' },
    receipt: null,
    items: [],
    meetings: [later],
    firstCopy: { awaited: [], refused: [], arrived: [], noCalendar: 'absent' },
    text: { summary: '', needToKnow: [], doneSinceLastPlan: [], learned: [], fyi: [], rows: [], meetingNotes: {}, sections: [], noAccessNew: null, cleanUp: null },
    pastDays: [],
    notes: null,
  });
  const [today = '', rest = ''] = plan.split('## Later this week', 2);

  expect(today).toContain(NO_CALENDAR);
  expect(rest).toContain('Review');
  expect(rest).not.toContain(NO_CALENDAR);
});

it('a block on a day that the plan does not show is refused as a wrong text, not as a fault of the disk', async () => {
  const [collect, text] = ['work/.marcel/collect.json', 'work/.marcel/plan-text.json'];
  const files = createFilesFake({
    folders: { work: [] },
    texts: {
      [collect]: JSON.stringify({ ok: true, startedAt: NOW, endedAt: NOW, agentPlugins: [], sources: [] }),
      [text]: JSON.stringify({ rows: [{ start: '2027-01-17T16:00:00Z', type: 'Next', text: 'Do it.' }] }),
      'work/.marcel/memory/profile.md': '- Time zone: Asia/Shanghai\n',
      'work/.marcel/store/Calendar/_agenda.jsonl': '',
    },
  });
  const places = { workspace: 'work', home: 'work/.marcel', store: 'work/.marcel/store', version: '1.2.0', computerZone: 'Europe/Paris' };
  const plan = createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(NOW, 0), logger: createLoggerFake(), ...places });

  expect(await plan(collect, text)).toMatchObject({ ok: false, error: { cause: 'invalid-text', message: expect.stringContaining('"Next" on Monday 2027-01-18') } });
  expect(files.written).toEqual({});
});
