import { describe, expect, it } from 'bun:test';
import type { PlannedMove } from './move-list.ts';
import type { AskedLine } from './write-batch.ts';
import { argumentsOf, askedLinesOf, inputOf, lineOf, readDryRun, refusedTarget } from './write-batch.ts';
import type { AskedWrite } from './write-ops.ts';

const OP = { op: 'add', list: 'Tasks', title: 'Send the offer' };
const TASK: AskedWrite = { kind: 'task', command: 'apply-todo-ops', options: {}, op: OP, title: 'Send the offer', why: 'A promise.' };
const DRAFT: AskedWrite = {
  kind: 'calendar',
  command: 'create-calendar-draft',
  options: { subject: 'Prep', start: '2026-12-18T09:00' },
  op: null,
  title: 'Prep',
  why: 'Prep time.',
};
const MESSAGES = [
  { id: 'AAMk-1', key: '<1@mail>' },
  { id: 'AAMk-2', key: '<2@mail>' },
];
const MOVE: PlannedMove = {
  thread: 'Mailbox/a.md',
  subject: 'The offer',
  from: 'Inbox',
  to: 'Waiting',
  rule: null,
  summary: 'They must answer.',
  last: '2026-12-07T08:00:00Z',
  messages: MESSAGES,
};
const NO_MAIL = { thread: null, from: null, last: null, messages: [] };

const lines = askedLinesOf([DRAFT, TASK], [MOVE, { ...MOVE, thread: 'Mailbox/b.md' }]);
const at = (index: number): AskedLine => lines[index];
const firstOf = (asked: ReadonlyArray<AskedLine>): AskedLine => asked[0];
const answer = (data: unknown): string => JSON.stringify({ ok: true, data });
const failure = (error: string, errorCode?: string): string => JSON.stringify({ ok: false, error, errorCode });

describe('the lines of a write batch', () => {
  it('the tasks come first, then the calendar drafts, then one line for each thread that moves', () => {
    const move = {
      kind: 'move' as const,
      command: 'move-mail-message',
      options: { to: 'Waiting' },
      op: null,
      from: 'Inbox',
      last: '2026-12-07T08:00:00Z',
      messages: MESSAGES,
      title: 'The offer',
      why: 'They must answer.',
    };

    expect(lines).toEqual([
      { n: 1, ...TASK, ...NO_MAIL },
      { n: 2, ...DRAFT, ...NO_MAIL },
      { n: 3, ...move, thread: 'Mailbox/a.md' },
      { n: 4, ...move, thread: 'Mailbox/b.md' },
    ]);
  });

  it('a To Do op and the ids of a move go in an input file; each value stays in the argument of its option', () => {
    expect(inputOf(at(0), 'C:/run/writes')).toEqual({ path: 'C:/run/writes/line-1.json', text: JSON.stringify({ ops: [OP] }) });
    expect(inputOf(at(1), 'C:/run/writes')).toBeUndefined();
    expect(inputOf(at(2), 'C:/run/writes')).toEqual({ path: 'C:/run/writes/line-3.txt', text: 'AAMk-1\nAAMk-2\n' });

    expect(argumentsOf(at(0), 'C:/run/writes')).toEqual(['apply-todo-ops', '--file=C:/run/writes/line-1.json']);
    expect(argumentsOf(at(1), 'C:/run/writes')).toEqual(['create-calendar-draft', '--subject=Prep', '--start=2026-12-18T09:00']);
    expect(argumentsOf(at(2), 'C:/run/writes')).toEqual(['move-mail-message', '--ids-file=C:/run/writes/line-3.txt', '--to=Waiting']);
  });

  it('a value that starts with -- cannot become an option', () => {
    const line = firstOf(askedLinesOf([{ ...DRAFT, options: { subject: '--repeat', location: '--count 5' } }], []));

    expect(argumentsOf(line, 'C:/run/writes')).toEqual(['create-calendar-draft', '--subject=--repeat', '--location=--count 5']);
  });

  it('a move to Deleted Items, Junk Email, Outbox or a folder in one of them is refused; another target is not', () => {
    const reasonFor = (to: string): string | undefined => refusedTarget(firstOf(askedLinesOf([], [{ ...MOVE, to }])));

    for (const to of ['Deleted Items', 'deleteditems', ' Junk Email', 'junkemail', 'OUTBOX', 'Deleted Items/Old', 'Recoverable Items']) {
      expect([to, reasonFor(to)]).toEqual([to, `a batch never moves mail to ${to}`]);
    }
    expect(reasonFor('Waiting')).toBeUndefined();
    expect(reasonFor('Outbox ideas')).toBeUndefined();
    expect(refusedTarget(at(1))).toBeUndefined();
  });
});

describe('the answer of a dry run', () => {
  it('a dry run with changes is planned, with the state before; its title replaces an empty one', () => {
    const before = { taskId: 't1', title: 'Old task' };
    const dryRun = readDryRun(answer({ dryRun: true, command: 'apply-todo-ops', changes: [{ action: 'update-task', target: '/x', before }] }));

    expect(dryRun).toEqual({ kind: 'planned', before: [before] });
    expect(lineOf(at(0), { kind: 'planned', before: [before] })).toEqual({ ...at(0), state: 'planned', before: [before], reason: null });
    expect(lineOf({ ...at(0), title: '' }, { kind: 'planned', before: [before] }).title).toBe('Old task');
    expect(lineOf({ ...at(1), title: '' }, { kind: 'planned', before: [{ subject: '[DRAFT] Prep' }] }).title).toBe('[DRAFT] Prep');
    expect(lineOf({ ...at(1), title: '' }, { kind: 'planned', before: [null] }).title).toBe('create-calendar-draft');
    expect(lineOf({ ...at(1), title: '' }, { kind: 'refused', reason: 'x' }).title).toBe('create-calendar-draft');
  });

  it('a new item has no state before', () => {
    expect(readDryRun(answer({ dryRun: true, changes: [{ action: 'create-task', target: '/x' }], skipped: [] }))).toEqual({ kind: 'planned', before: [null] });
  });

  it('an error of the command refuses the line with its reason', () => {
    expect(readDryRun(failure('--list: no list with this name', 'list_not_found'))).toEqual({ kind: 'refused', reason: '--list: no list with this name' });
    expect(readDryRun(failure('a network error'))).toEqual({ kind: 'refused', reason: 'a network error' });
    expect(lineOf(at(0), { kind: 'refused', reason: 'no list' })).toEqual({ ...at(0), state: 'refused', before: [], reason: 'no list' });
  });

  it('a dry run with no change, or with one message that it passes over, refuses the line with the reason of the tool', () => {
    const skipped = [{ target: '/x', before: {}, reason: 'The message is no longer there.' }];
    const change = { action: 'move-message', target: '/y', before: {} };

    expect(readDryRun(answer({ dryRun: true, changes: [], skipped }))).toEqual({ kind: 'refused', reason: 'The message is no longer there.' });
    expect(readDryRun(answer({ dryRun: true, changes: [change], skipped }))).toEqual({ kind: 'refused', reason: 'The message is no longer there.' });
    expect(readDryRun(answer({ dryRun: true, changes: [], skipped: [{}] }))).toEqual({ kind: 'refused', reason: 'the dry run passes over an item' });
    expect(readDryRun(answer({ dryRun: true, changes: [] }))).toEqual({ kind: 'refused', reason: 'the dry run shows no change' });
  });

  it('no sign-in, a text that is not JSON, or an answer that is not a dry run stops the run', () => {
    const codes = ['not_authenticated', 'secondary_token_unavailable', 'auth_cancelled', 'sign_in_in_progress', 'token_cache_unwritable', 'token_helper_unavailable'];
    for (const code of codes) expect(readDryRun(failure('no token', code))).toEqual({ kind: 'stopped', message: 'no token' });
    const noAnswer: unknown = { kind: 'stopped', message: 'ask-marcel-office-write gave no dry run' };
    for (const text of ['', 'boom', '[]', answer({ done: 1, runId: 'r1', changes: [] }), answer(null), JSON.stringify({ ok: false }), answer({ dryRun: true })]) {
      const read: unknown = readDryRun(text);
      expect([text, read]).toEqual([text, noAnswer]);
    }
  });
});
