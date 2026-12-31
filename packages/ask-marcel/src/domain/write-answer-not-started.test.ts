import { describe, expect, it } from 'bun:test';
import { readWriteAnswer } from './write-answer.ts';

// From version 3.3.0, ask-marcel-office-write refuses a move of a task while the work of an earlier move is open. Each of these
// refusals says that this run changed nothing, so the same command can try the line again.
describe('a write that the tool did not start, because of an earlier one', () => {
  it.each([['todo_move_not_finished'], ['work_running'], ['work_unreadable']])('is a line that can be tried again: %s', (errorCode) => {
    const reason = 'Nothing changed now. Wait 10 minutes, then run this command again.';

    expect(readWriteAnswer(JSON.stringify({ ok: false, errorCode, error: reason }))).toEqual({ kind: 'written', state: 'failed', runId: null, reason, changes: [] });
  });

  // The tool reads the dates before it changes the task or makes its copy.
  it('is a line that can be tried again when the dates of a task do not come in its time zone', () => {
    const reason = 'Graph did not give the dates of the task in the time zone of the mailbox. Nothing changed.';

    expect(readWriteAnswer(JSON.stringify({ ok: false, errorCode: 'todo_dates_not_in_zone', error: reason }))).toMatchObject({ state: 'failed', reason });
  });

  it('is not known when the copy of the task is made', () => {
    expect(readWriteAnswer(JSON.stringify({ ok: false, errorCode: 'todo_move_failed', error: 'The copy of the task is made' }))).toMatchObject({ state: 'unknown' });
  });
});
