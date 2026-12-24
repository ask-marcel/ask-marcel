import { describe, expect, it } from 'bun:test';
import { readWriteAnswer } from './write-answer.ts';

// ask-marcel-office-write 1.2.0 gives the next step in `hint` when it does not know if Microsoft made the item.
const HINT = 'Look with find-mail-drafts before a new try.';
const CHANGE = { before: {}, after: { id: 't1' } };
const failure = (fields: object): unknown => readWriteAnswer(JSON.stringify({ ok: false, error: 'the answer was lost.', ...fields }));

describe('the next step that the write tool gives', () => {
  it('stands in the reason of a write that possibly made the item', () => {
    expect(failure({ source: 'graph', hint: HINT })).toMatchObject({ state: 'unknown', reason: `the answer was lost. Next step: ${HINT}` });
  });

  it('stands in the reason of each item of a batch that possibly was made', () => {
    const failed = [{ target: '/x', reason: 'the answer was lost.', hint: HINT }, { target: '/y', reason: 'refused' }, { hint: HINT }];

    expect(readWriteAnswer(JSON.stringify({ ok: true, data: { runId: 'r1', changes: [CHANGE], failed } }))).toMatchObject({
      state: 'partial',
      reason: `the answer was lost. Next step: ${HINT}; refused; an item failed Next step: ${HINT}`,
    });
  });

  it('stands in the reason of a refusal too: a busy server can answer after it made the item', () => {
    expect(failure({ errorCode: 'activityLimitReached', hint: HINT })).toMatchObject({ state: 'failed', reason: `the answer was lost. Next step: ${HINT}` });
  });

  it('is left out when the run stops, and when it has no text', () => {
    expect(failure({ errorCode: 'not_authenticated', hint: HINT })).toEqual({ kind: 'stopped', message: 'the answer was lost.' });
    expect(failure({ hint: '' })).toMatchObject({ reason: 'the answer was lost.' });
    expect(failure({ hint: 7 })).toMatchObject({ reason: 'the answer was lost.' });
  });
});
