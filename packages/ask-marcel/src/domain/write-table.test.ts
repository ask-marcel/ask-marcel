import { describe, expect, it } from 'bun:test';
import type { BatchLine } from './write-batch.ts';
import { writeTable } from './write-table.ts';

const line = (fields: Partial<BatchLine>): BatchLine => ({
  n: 1,
  kind: 'task',
  command: 'apply-todo-ops',
  options: {},
  op: { op: 'add', list: 'Tasks', title: 'Send the offer', due: '2026-12-18' },
  thread: null,
  from: null,
  last: null,
  messages: [],
  title: 'Send the offer',
  why: 'A promise.',
  state: 'planned',
  before: [],
  reason: null,
  ...fields,
});
const DRAFT: Partial<BatchLine> = { kind: 'calendar', command: 'create-calendar-draft', op: null, title: 'Prep', options: { subject: 'Prep', start: '2026-12-18T09:00' } };
const MOVE: Partial<BatchLine> = { kind: 'move', command: 'move-mail-message', op: null, title: 'The offer', from: 'Inbox', options: { to: 'Waiting' } };
// A bar in a cell, as the table writes it. String.raw of Bun escapes `…`, so the template is a plain one.
const ESCAPED_BAR = String.raw`\|`;

describe('the table of a write batch, for the owner', () => {
  it('has one table for each kind with its change and its reason, and a table of the refused lines', () => {
    const update = { op: 'update', list: 'Tasks', id: 'task-1', set: { status: 'completed' } };
    const planner = { command: 'update-planner-task', op: null, options: { 'task-id': 'x', title: 'Room', due: '2026-12-19' }, title: 'Room' };
    const lines = [
      line({}),
      line({ n: 2, op: update, title: 'Old task', why: 'Done in the call.' }),
      line({ ...planner, n: 3 }),
      line({ ...DRAFT, n: 4, why: 'Prep time.' }),
      line({ ...MOVE, n: 5, why: 'They must answer.' }),
      line({ ...MOVE, n: 6, state: 'refused', reason: 'The message is no longer there.' }),
    ];

    expect(writeTable('2026-12-17T09-15-00Z', lines)).toBe(
      [
        '# Write batch 2026-12-17T09-15-00Z',
        '',
        '5 lines planned, 1 refused. Nothing is written in Microsoft 365.',
        '',
        '## Tasks',
        '',
        '| No | Title | Change | Why |',
        '|---|---|---|---|',
        '| 1 | Send the offer | add (list: Tasks, due: 2026-12-18) | A promise. |',
        '| 2 | Old task | update (list: Tasks, set: {"status":"completed"}) | Done in the call. |',
        '| 3 | Room | update-planner-task (title: Room, due: 2026-12-19) | A promise. |',
        '',
        '## Calendar drafts',
        '',
        '| No | Title | Change | Why |',
        '|---|---|---|---|',
        '| 4 | Prep | create-calendar-draft (start: 2026-12-18T09:00) | Prep time. |',
        '',
        '## Mail moves',
        '',
        '| No | Title | Change | Why |',
        '|---|---|---|---|',
        '| 5 | The offer | Inbox → Waiting | They must answer. |',
        '',
        '## Refused lines',
        '',
        '| No | Title | Change | Reason |',
        '|---|---|---|---|',
        '| 6 | The offer | Inbox → Waiting | The message is no longer there. |',
        '',
      ].join('\n')
    );
  });

  it('a bar or a line break in a subject does not break the table; a long value is cut; an empty table is not there', () => {
    const [body, location] = ['x'.repeat(90), 'y'.repeat(80)];
    const table = writeTable('id', [line({ ...DRAFT, title: 'A | B\nC', options: { subject: 'A | B\nC', body, location } })]);

    expect(table).toContain(`| 1 | A ${ESCAPED_BAR} B C | create-calendar-draft (body: ${'x'.repeat(80)}…, location: ${location}) | A promise. |`);
    expect(table).not.toContain('## Tasks');
    expect(table).not.toContain('## Refused lines');
  });
});
