import { describe, expect, it } from 'bun:test';
import type { AgendaRow } from './agenda.ts';
import type { MoveChoice } from './clean-up.ts';
import type { Item } from './items.ts';
import type { PlanText } from './plan-text.ts';
import type { PlanView } from './plan-view.ts';
import { renderPlan } from './plan-view.ts';
import type { ReadingAccount } from './reading-account.ts';

// Tuesday 2026-12-08, 10:00 in Asia/Singapore (UTC+8).
const NOW = new Date('2026-12-08T02:00:00.000Z');
const ZONE = { zone: 'Asia/Singapore', source: 'store' as const, note: 'Singapore Standard Time, Singapore, UTC+8' };

const item = (id: number, fields: Partial<Item> = {}): Item => ({
  id,
  kind: 'action',
  state: 'open',
  title: `Item ${id}`,
  due: null,
  who: null,
  keys: {},
  links: {},
  since: '2026-12-07T02:00:00.000Z',
  updated: '2026-12-07T02:00:00.000Z',
  closed: null,
  why: null,
  ...fields,
});
const meeting = (eventId: string, start: string, end: string, subject: string, fields: Partial<AgendaRow> = {}): AgendaRow => ({
  eventId,
  start,
  end,
  subject,
  response: 'accepted',
  cancelled: false,
  sensitivity: 'normal',
  ...fields,
});
const NO_TEXT: PlanText = { summary: '', needToKnow: [], doneSinceLastPlan: [], learned: [], fyi: [], rows: [], meetingNotes: {}, sections: [], noAccessNew: null, cleanUp: null };

const view = (fields: Partial<PlanView> = {}): PlanView => ({
  now: NOW,
  zone: ZONE,
  weekStart: '2026-12-07',
  made: null,
  version: '0.1.0',
  sources: [
    { source: 'decant', status: 'done' },
    { source: 'tickets', status: 'failed', reason: 'exit code 1: no token' },
  ],
  noAccess: { files: 2, whole: 0, unread: 1, gap: false },
  cleanUp: { kind: 'missing' },
  receipt: null,
  items: [],
  meetings: [],
  text: NO_TEXT,
  pastDays: [],
  notes: null,
  ...fields,
});

const movesTo = (folder: string, count: number): ReadonlyArray<MoveChoice> =>
  Array.from({ length: count }, (_, at) => ({ thread: `Mailbox/${folder}${at}.md`, folder, rule: null, summary: 'It ended.' }));

// A bar in a cell, as the table writes it.
const ESCAPED_BAR = String.raw`\|`;

const linesOf = (text: string): ReadonlyArray<string> => text.split('\n');

describe('the plan as a view of the data', () => {
  it('the header: the times of the zone, where the zone came from, the sources, the planned commands, no access and the version', () => {
    const plan = renderPlan(view({ made: '2026-12-07 09:00', text: { ...NO_TEXT, noAccessNew: 1 } }));

    expect(linesOf(plan).slice(0, 10)).toEqual([
      '# Plan, week of 2026-12-07',
      '',
      '- Made: 2026-12-07 09:00 · Updated: **2026-12-08 10:00**',
      '- Time zone: Asia/Singapore (from the store; the profile line "Singapore Standard Time, Singapore, UTC+8" is not a zone name)',
      '- Sources: decant done · tickets failed (exit code 1: no token)',
      '- Planned command missing: `write`',
      '- No access: 2 files (1 new), 1 lines not read',
      '- Mail clean-up: missing',
      '- Plugins: no receipt yet',
      '- Version: 0.1.0',
    ]);
    expect(renderPlan(view({ noAccess: null }))).toContain('- No access: 0 files');
    expect(renderPlan(view())).toContain('- Made: 2026-12-08 10:00 · Updated: **2026-12-08 10:00**');
  });

  it('the meetings of today come from the agenda, in the zone: 08:00 UTC is 16:00; a cancelled or declined meeting is left out', () => {
    const meetings = [
      meeting('E1', '2026-12-08T08:00:00Z', '2026-12-08T08:30:00Z', 'Weekly review'),
      meeting('E2', '2026-12-08T03:00:00Z', '2026-12-08T03:30:00Z', 'Cancelled call', { cancelled: true }),
      meeting('E3', '2026-12-08T04:00:00Z', '2026-12-08T05:00:00Z', 'Declined call', { response: 'declined' }),
      meeting('E4', '2026-12-08T15:30:00Z', '2026-12-08T16:30:00Z', 'Late call | with a bar'),
    ];
    const rows = [{ start: '2026-12-08T07:30:00Z', end: '2026-12-08T08:00:00Z', type: '**Prep** Weekly review', text: 'read the figures' }];
    const text: PlanText = { ...NO_TEXT, summary: 'A day of reviews.', rows, meetingNotes: { E1: 'organizer: Sender One' }, doneSinceLastPlan: ['The offer is sent'] };

    const plan = renderPlan(view({ meetings, text }));

    expect(plan).toContain(
      [
        '## Tuesday 2026-12-08 (plan made 10:00)',
        '',
        'A day of reviews.',
        '',
        'Done since last plan:',
        '- The offer is sent',
        '',
        '| Time | Type | Action |',
        '|---|---|---|',
        '| 15:30–16:00 | **Prep** Weekly review | read the figures |',
        '| 16:00–16:30 | Meeting | Weekly review (organizer: Sender One) |',
        `| 23:30–00:30 (+1) | Meeting | Late call ${ESCAPED_BAR} with a bar |`,
      ].join('\n')
    );
    expect(plan).not.toContain('Cancelled call');
    expect(plan).not.toContain('Declined call');
  });

  it('the actions of today: each open item due today or before, with its number and its draft link; an item due later goes to the tasks', () => {
    const items = [
      item(1, { due: '2026-12-08', title: 'Reply on the offer', links: { draft: 'https://example.test/d/1', context: '.auto-chef/context/a.md' } }),
      item(2, { due: '2026-12-06', title: 'Late answer' }),
      item(3, { kind: 'task', due: '2026-12-10', title: 'Prepare the report', who: 'Sender Two' }),
      item(4, { kind: 'task', due: null, title: 'Someday' }),
      item(5, { due: '2026-12-08', title: 'Done already', state: 'done' }),
    ];

    const plan = renderPlan(view({ items }));

    expect(plan).toContain(
      ['Actions today:', '- #2 Late answer (due 2026-12-06)', '- #1 Reply on the offer ([draft](https://example.test/d/1), [context](.auto-chef/context/a.md))'].join('\n')
    );
    expect(plan).toContain(
      [
        '## Your tasks — next days',
        '',
        '| Id | Date | Task | With / note |',
        '|---|---|---|---|',
        '| #3 | 2026-12-10 | Prepare the report | Sender Two |',
        '| #4 |  | Someday |  |',
      ].join('\n')
    );
    expect(plan).not.toContain('Done already');
  });

  it('decisions and waiting items come from the items, by date; no open item gives one plain line', () => {
    const items = [
      item(1, { kind: 'decision', title: 'Approve the offer?', who: 'Sender One', due: '2026-12-09', why: 'the price changed' }),
      item(2, { kind: 'waiting', title: 'The signed contract', who: 'Sender Two', due: '2026-12-11' }),
      item(3, { kind: 'waiting', title: 'The figures', who: 'Sender Three', due: '2026-12-09' }),
    ];

    const plan = renderPlan(view({ items }));
    const empty = renderPlan(view());

    expect(plan).toContain(
      ['## Decisions for you', '', '| Id | Question | Who | By | Why |', '|---|---|---|---|---|', '| #1 | Approve the offer? | Sender One | 2026-12-09 | the price changed |'].join(
        '\n'
      )
    );
    expect(plan).toContain(
      [
        '## Waiting on others',
        '',
        '| Id | Chase on | Who | What |',
        '|---|---|---|---|',
        '| #3 | 2026-12-09 | Sender Three | The figures |',
        '| #2 | 2026-12-11 | Sender Two | The signed contract |',
      ].join('\n')
    );
    expect(empty).toContain('## Decisions for you\n\nNo open decision.');
    expect(empty).toContain('## Waiting on others\n\nNo waiting item.');
    expect(empty).toContain('## Your tasks — next days\n\nNo task.');
  });

  it('the text of the agent: need to know, learned, FYI and its sections; the later meetings of the week from the agenda', () => {
    const text: PlanText = {
      ...NO_TEXT,
      needToKnow: ['**Deadline** the offer is due on Thursday'],
      learned: ['A new move rule for the newsletters'],
      fyi: ['The release — the team of Sender Two'],
      sections: [{ title: 'Clean-up', body: '| Folder | Moves |\n|---|---|\n| Archive | 3 |' }],
    };
    const meetings = [meeting('E5', '2026-12-10T01:00:00Z', '2026-12-10T02:00:00Z', 'Planning'), meeting('E6', '2026-12-14T01:00:00Z', '2026-12-14T02:00:00Z', 'Next week')];

    const plan = renderPlan(view({ text, meetings }));

    expect(plan).toContain('## Need to know (2026-12-08)\n\n- **Deadline** the offer is due on Thursday');
    expect(plan).toContain('## Learned since last run\n\n- A new move rule for the newsletters');
    expect(plan).toContain('FYI (team handles, no action):\n- The release — the team of Sender Two');
    expect(plan).toContain('## Clean-up\n\n| Folder | Moves |\n|---|---|\n| Archive | 3 |');
    expect(plan).toContain(
      ['## Later this week', '', '| Day | Time | Type | Meeting |', '|---|---|---|---|', '| Thursday 2026-12-10 | 09:00–10:00 | Meeting | Planning |'].join('\n')
    );
    expect(plan).not.toContain('Next week');
  });

  it('the days before today and the notes of the owner come back as they were', () => {
    const monday = '## Monday 2026-12-07 (plan made 09:00)\n\nA quiet day.\n';

    const plan = renderPlan(view({ pastDays: [monday], notes: 'Call the bank on Friday.\n' }));
    const noNotes = renderPlan(view());

    expect(plan.indexOf(monday)).toBeLessThan(plan.indexOf('## Tuesday 2026-12-08'));
    expect(plan.endsWith('## Your notes\n\nCall the bank on Friday.\n')).toBe(true);
    expect(noNotes.endsWith('## Your notes\n\nWrite your own notes here. Each run keeps this section as it is.\n')).toBe(true);
  });
});

const lineOf = (plan: string, start: string): string | undefined => linesOf(plan).find((line) => line.startsWith(start));
const noAccessLine = (fields: Partial<PlanView>): string | undefined => lineOf(renderPlan(view(fields)), '- No access:');

describe('the plan view: the edges', () => {
  it('the No access line: no "new" part with no count from the agent, no chats part with 0 of them, no "not read" part with 0 unread lines, the gap only when it can be', () => {
    expect(noAccessLine({})).toBe('- No access: 2 files, 1 lines not read');
    expect(noAccessLine({ noAccess: { files: 3, whole: 0, unread: 0, gap: false } })).toBe('- No access: 3 files');
    expect(noAccessLine({ noAccess: { files: 0, whole: 2, unread: 0, gap: true } })).toBe(
      '- No access: 0 files, 2 chats or channels; the list can miss files: no run for more than 30 days'
    );
    expect(noAccessLine({ noAccess: null })).toBe('- No access: 0 files');
  });

  it('C1: the clean-up line and the clean-up table, after "Learned since last run" and before the free sections', () => {
    const cleanUp = {
      moves: [...movesTo('Waiting', 12), ...movesTo('Archive 2026', 7), ...movesTo('archive 2026', 1)],
      stay: [{ reason: 'not sure | two folders', threads: movesTo('', 14).map((move) => move.thread) }],
      otherMoves: [],
    };
    const text = { ...NO_TEXT, cleanUp, sections: [{ title: 'Clean-up', body: 'The drafts.' }] };
    const plan = renderPlan(view({ text, cleanUp: { kind: 'ok', atCollect: 34 } }));

    expect(lineOf(plan, '- Mail clean-up:')).toBe('- Mail clean-up: Inbox 34 · moves 20 (2 folders) · stay 14');
    expect(plan).toContain(
      [
        '## Learned since last run\n\nNothing new.',
        '## Mail clean-up (proposed 10:00)',
        [
          '| Where | Threads | Why |',
          '|---|---|---|',
          '| Waiting | 12 |  |',
          '| Archive 2026 | 8 |  |',
          `| Stays in the Inbox | 14 | not sure ${ESCAPED_BAR} two folders |`,
          '| **Inbox** | **34** | 34 at the collect |',
        ].join('\n'),
        '## Clean-up\n\nThe drafts.',
      ].join('\n\n')
    );
  });

  it('C9 and C20: counts that plan could not check say so; the moves of the other folders come after the Inbox row', () => {
    const otherMoves = [...movesTo('Archive 2026', 2).map((move) => ({ ...move, from: 'To do' })), ...movesTo('archive 2026', 1).map((move) => ({ ...move, from: 'to do' }))];
    const cleanUp = { moves: [], stay: [], otherMoves };
    const plan = renderPlan(view({ text: { ...NO_TEXT, cleanUp }, cleanUp: { kind: 'not-checked', why: 'no Inbox list of changes' } }));

    expect(lineOf(plan, '- Mail clean-up:')).toBe('- Mail clean-up: not checked (no Inbox list of changes) · Inbox 0 · moves 0 (0 folders) · stay 0 · other moves 3');
    expect(plan).toContain('| **Inbox** | **0** | not checked |\n| To do → Archive 2026 | 3 | other folder |\n\n## Later this week');
  });

  it('R5, P12 and P13: the receipt of the last close gives a header line, and Need to know a bullet for each failed plugin, before the facts of the agent', () => {
    const failed = { name: 'team-goals', hash: 'bbbbbbbbbbbb', result: 'failed', proof: null, why: 'the task is locked' };
    const receipt = { at: '2026-12-08T01:10:00.000Z', noReceipt: null, plugins: [], entries: [failed] };
    const plan = renderPlan(view({ receipt, text: { ...NO_TEXT, needToKnow: ['A fact'] } }));

    expect(lineOf(plan, '- Plugins')).toBe('- Plugins (last close 2026-12-08 09:10): 1 failed');
    expect(plan).toContain('## Need to know (2026-12-08)\n\n- **Plugin** team-goals failed at the last close: the task is locked\n- A fact');
  });

  it('C2: no counts give no clean-up table', () => {
    expect(renderPlan(view())).not.toContain('## Mail clean-up');
  });

  it('an empty day: no summary, no done list, one plain line for the table and for the actions', () => {
    const plan = renderPlan(view({ text: { ...NO_TEXT, summary: ' '.repeat(3) } }));

    expect(plan).toContain('## Tuesday 2026-12-08 (plan made 10:00)\n\nNo meeting and no block today.\n\nActions today:\n- None.\n\n## Your tasks');
    expect(plan).toContain('## Need to know (2026-12-08)\n\nNothing new.\n\n## Learned since last run\n\nNothing new.\n\n## Later this week\n\nNo other meeting this week.');
    expect(plan).not.toContain('FYI');
  });

  it('the rows of today by start time, from the agenda in any order; a block with no end shows its start only; a summary is trimmed', () => {
    const meetings = [meeting('E2', '2026-12-08T06:00:00Z', '2026-12-08T07:00:00Z', 'Second'), meeting('E1', '2026-12-08T01:00:00Z', '2026-12-08T02:00:00Z', 'First')];
    const rows = [
      { start: '2026-12-08T08:00:00Z', end: null, type: 'Focus', text: 'the report' },
      { start: '2026-12-08T03:00:00Z', end: '2026-12-08T03:30:00Z', type: 'Follow-up', text: 'line one\nline two' },
    ];
    const plan = renderPlan(view({ meetings, text: { ...NO_TEXT, summary: '  A day.  ', rows, doneSinceLastPlan: ['One', 'Two'], needToKnow: ['A', 'B'] } }));

    expect(plan).toContain(
      [
        '## Tuesday 2026-12-08 (plan made 10:00)',
        '',
        'A day.',
        '',
        'Done since last plan:',
        '- One',
        '- Two',
        '',
        '| Time | Type | Action |',
        '|---|---|---|',
        '| 09:00–10:00 | Meeting | First |',
        '| 11:00–11:30 | Follow-up | line one line two |',
        '| 14:00–15:00 | Meeting | Second |',
        '| 16:00 | Focus | the report |',
      ].join('\n')
    );
    expect(plan).toContain('## Need to know (2026-12-08)\n\n- A\n- B\n\n## Learned');
  });

  it('later this week: from tomorrow to Sunday, in time order; a meeting of today is not later', () => {
    const meetings = [
      meeting('E3', '2026-12-13T02:00:00Z', '2026-12-13T03:00:00Z', 'Sunday call'),
      meeting('E2', '2026-12-09T02:00:00Z', '2026-12-09T03:00:00Z', 'Wednesday call'),
      meeting('E1', '2026-12-08T06:00:00Z', '2026-12-08T07:00:00Z', 'Today call'),
    ];
    const plan = renderPlan(view({ meetings }));

    expect(plan).toContain(
      [
        '## Later this week',
        '',
        '| Day | Time | Type | Meeting |',
        '|---|---|---|---|',
        '| Wednesday 2026-12-09 | 10:00–11:00 | Meeting | Wednesday call |',
        '| Sunday 2026-12-13 | 10:00–11:00 | Meeting | Sunday call |',
        '',
        '## Your notes',
      ].join('\n')
    );
  });

  it('a past day and a section of the agent keep their text, with no extra blank lines; a section title is trimmed', () => {
    const plan = renderPlan(
      view({ pastDays: ['## Monday 2026-12-07 (plan made 09:00)\n\nA quiet day.\n\n'], text: { ...NO_TEXT, sections: [{ title: ' Clean-up ', body: 'Nothing.\n\n' }] } })
    );

    expect(plan).toContain('A quiet day.\n\n## Tuesday 2026-12-08');
    expect(plan).toContain('## Clean-up\n\nNothing.\n\n## Later this week');
  });

  it('the item tables: only open items of their kind, by date then number, empty cells for a missing value; no waiting or decision in the actions', () => {
    const items = [
      item(1, { kind: 'decision', title: 'Choose', due: '2026-12-08' }),
      item(2, { kind: 'waiting', title: 'Wait', due: '2026-12-08' }),
      item(3, { kind: 'waiting', title: 'Wait later' }),
      item(4, { kind: 'task', title: 'Task B', due: '2026-12-12' }),
      item(5, { kind: 'action', title: 'Task A', due: '2026-12-12' }),
      item(6, { kind: 'task', title: 'Task C', due: '2026-12-10' }),
      item(7, { kind: 'task', title: 'Task D' }),
      item(8, { kind: 'task', title: 'Task E', due: '2026-12-09' }),
      item(9, { kind: 'decision', title: 'Choose later', due: '2026-12-09', state: 'no-answer' }),
    ];
    const plan = renderPlan(view({ items }));

    expect(plan).toContain('Actions today:\n- None.');
    expect(plan).toContain(
      ['| #8 | 2026-12-09 | Task E |  |', '| #6 | 2026-12-10 | Task C |  |', '| #4 | 2026-12-12 | Task B |  |', '| #5 | 2026-12-12 | Task A |  |', '| #7 |  | Task D |  |'].join(
        '\n'
      )
    );
    expect(plan).toContain('|---|---|---|---|---|\n| #1 | Choose |  | 2026-12-08 |  |\n\n## Waiting');
    expect(plan).toContain('|---|---|---|---|\n| #2 | 2026-12-08 |  | Wait |\n| #3 |  |  | Wait later |\n\n## Need');
  });
});

describe('the calendar drafts of the run', () => {
  it('an agenda row whose subject starts with "[DRAFT] " shows the type Draft, today and later this week: no invitation went out', () => {
    const meetings = [
      meeting('E1', '2026-12-08T06:00:00Z', '2026-12-08T06:30:00Z', '[DRAFT] Prep Offer review'),
      meeting('E2', '2026-12-08T06:30:00Z', '2026-12-08T07:00:00Z', 'Offer review'),
      meeting('E3', '2026-12-10T02:00:00Z', '2026-12-10T02:30:00Z', '[DRAFT] Actions Planning'),
      meeting('E4', '2026-12-10T03:00:00Z', '2026-12-10T04:00:00Z', 'Planning'),
    ];

    const plan = renderPlan(view({ meetings }));

    expect(plan).toContain(['| 14:00–14:30 | Draft | [DRAFT] Prep Offer review |', '| 14:30–15:00 | Meeting | Offer review |'].join('\n'));
    expect(plan).toContain(
      [
        '| Day | Time | Type | Meeting |',
        '|---|---|---|---|',
        '| Thursday 2026-12-10 | 10:00–10:30 | Draft | [DRAFT] Actions Planning |',
        '| Thursday 2026-12-10 | 11:00–12:00 | Meeting | Planning |',
      ].join('\n')
    );
  });
});

describe('the same meeting two times in the agenda', () => {
  it('rows with the same start, end and subject (after a trim) show as one row, today and later this week; the copy with a note wins', () => {
    const meetings = [
      meeting('E1', '2026-12-08T06:00:00Z', '2026-12-08T07:00:00Z', 'Offer review'),
      meeting('E2', '2026-12-08T06:00:00.000Z', '2026-12-08T07:00:00.000Z', ' Offer review '),
      meeting('E3', '2026-12-08T06:00:00Z', '2026-12-08T07:00:00Z', 'Offer review', { response: 'declined' }),
      meeting('E4', '2026-12-08T06:00:00Z', '2026-12-08T07:00:00Z', 'offer review'),
      meeting('E5', '2026-12-08T06:00:00Z', '2026-12-08T07:30:00Z', 'Offer review'),
      meeting('E6', '2026-12-10T02:00:00Z', '2026-12-10T03:00:00Z', 'Planning'),
      meeting('E7', '2026-12-10T02:00:00Z', '2026-12-10T03:00:00Z', 'Planning'),
      meeting('E8', '2026-12-10T02:00:00Z', '2026-12-10T03:00:00Z', 'Planning'),
    ];
    const text: PlanText = { ...NO_TEXT, meetingNotes: { E2: 'organizer: Sender One', E6: 'room 2', E8: 'other copy' } };

    const plan = renderPlan(view({ meetings, text }));

    expect(plan).toContain(
      [
        '|---|---|---|',
        '| 14:00–15:00 | Meeting | Offer review (organizer: Sender One) |',
        '| 14:00–15:00 | Meeting | offer review |',
        '| 14:00–15:30 | Meeting | Offer review |',
        '',
        'Actions today:',
      ].join('\n')
    );
    expect(plan).toContain(['|---|---|---|---|', '| Thursday 2026-12-10 | 10:00–11:00 | Meeting | Planning (room 2) |', '', '## Your notes'].join('\n'));
  });
});

describe('the private events of the agenda', () => {
  it('a private, personal or confidential event shows its time and the word Private, with no subject and no note, today and later this week', () => {
    const meetings = [
      meeting('E1', '2026-12-08T06:00:00Z', '2026-12-08T07:00:00Z', 'Doctor visit', { sensitivity: 'private' }),
      meeting('E2', '2026-12-08T08:00:00Z', '2026-12-08T09:00:00Z', 'Lawyer call', { sensitivity: 'confidential' }),
      meeting('E3', '2026-12-08T09:00:00Z', '2026-12-08T10:00:00Z', 'Offer review'),
      meeting('E4', '2026-12-08T10:00:00Z', '2026-12-08T11:00:00Z', 'Old agenda line', { sensitivity: '' }),
      meeting('E5', '2026-12-10T02:00:00Z', '2026-12-10T03:00:00Z', 'School meeting', { sensitivity: 'personal' }),
      meeting('E6', '2026-12-10T04:00:00Z', '2026-12-10T05:00:00Z', 'Bank visit', { sensitivity: 'private' }),
      meeting('E7', '2026-12-10T04:00:00Z', '2026-12-10T05:00:00Z', 'Bank visit', { sensitivity: 'private' }),
      meeting('E8', '2026-12-10T06:00:00Z', '2026-12-10T07:00:00Z', 'Dentist', { sensitivity: 'private', response: 'declined' }),
    ];
    const text: PlanText = { ...NO_TEXT, meetingNotes: { E1: 'bring the papers', E7: 'other copy', E3: 'room 2' } };

    const plan = renderPlan(view({ meetings, text }));

    expect(plan).toContain(
      [
        '| 14:00–15:00 | Meeting | Private |',
        '| 16:00–17:00 | Meeting | Private |',
        '| 17:00–18:00 | Meeting | Offer review (room 2) |',
        '| 18:00–19:00 | Meeting | Old agenda line |',
      ].join('\n')
    );
    expect(plan).toContain(
      ['|---|---|---|---|', '| Thursday 2026-12-10 | 10:00–11:00 | Meeting | Private |', '| Thursday 2026-12-10 | 12:00–13:00 | Meeting | Private |', '', '## Your notes'].join(
        '\n'
      )
    );
    for (const hidden of ['Doctor visit', 'Lawyer call', 'School meeting', 'Bank visit', 'Dentist', 'bring the papers', 'other copy']) expect(plan).not.toContain(hidden);
  });
});

describe('the reading account in the plan', () => {
  const account: ReadingAccount = {
    run: '2026-12-08T09-00-00Z',
    baseline: false,
    packs: 1,
    kinds: [{ kind: 'mail', new: 3, carriedIn: 1, read: 2, skipped: 1, resaves: 0, notRead: 1 }],
    rules: [{ rule: 'mail | from | noreply@example.com', count: 1 }],
    attachments: { listedNotRead: 0, sentToReader: 0 },
    notRead: [{ id: 'm1', kind: 'mail', title: 'Offer', source: 'Mailbox/threads/a/a.md', cause: 'no receipt line for the item', runs: 3 }],
    lostPruned: [],
  };

  it('shows the header line, the item not read in 3 runs in Need to know, and the section after it', () => {
    const lines = linesOf(renderPlan(view({ reading: { account, quiet: [] } })));
    const at = (text: string): number => lines.findIndex((line) => line.startsWith(text));

    expect(lines).toContain('- Reading: 4 items. Read 2 · Skipped by your rules 1 · Re-saves 0 · Not read 1 (carried to the next run)');
    expect(lines).toContain('- Not read in 3 runs: mail "Offer" (Mailbox/threads/a/a.md). Cause: no receipt line for the item.');
    expect([at('## Need to know') < at('## Reading account (1 packs)'), at('## Reading account (1 packs)') < at('## Learned since last run')]).toEqual([true, true]);
  });

  it('shows no reading line and no section for a run with no reading, or for the baseline section', () => {
    const none = renderPlan(view({ reading: null }));
    const baseline = renderPlan(view({ reading: { account: { ...account, baseline: true }, quiet: [] } }));

    expect([none.includes('Reading'), baseline.includes('- Reading: first run'), baseline.includes('## Reading account')]).toEqual([false, true, false]);
  });
});

describe('the plan, in more cases', () => {
  it('shows the first copy of a meeting when no copy has a note', () => {
    const meetings = [
      meeting('E1', '2026-12-08T06:00:00Z', '2026-12-08T07:00:00Z', 'Offer review'),
      meeting('E2', '2026-12-08T06:00:00Z', '2026-12-08T07:00:00Z', 'Offer review', { sensitivity: 'private' }),
    ];

    expect(renderPlan(view({ meetings }))).toContain('| 14:00–15:00 | Meeting | Offer review |');
  });

  it('adds only the reading line to the plan of the baseline run', () => {
    const account: ReadingAccount = {
      run: '2026-12-08T09-00-00Z',
      baseline: true,
      packs: 0,
      kinds: [],
      rules: [],
      attachments: { listedNotRead: 0, sentToReader: 0 },
      notRead: [],
      lostPruned: [],
    };
    const baseline = renderPlan(view({ reading: { account, quiet: [] } }));

    expect(baseline.replace('- Reading: first run, the store is the baseline. No item to read.\n', '')).toBe(renderPlan(view({ reading: null })));
  });
});
