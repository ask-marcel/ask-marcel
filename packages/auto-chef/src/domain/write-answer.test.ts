import { describe, expect, it } from 'bun:test';
import { commandsOff, readWriteAnswer } from './write-answer.ts';

const CHANGE = { action: 'move-message', target: '/me/messages/AAMk-1/move', before: { messageId: 'AAMk-1' }, after: { messageId: 'AAMk-9' } };
const answer = (data: unknown): unknown => readWriteAnswer(JSON.stringify({ ok: true, data }));
const failure = (fields: object): unknown => readWriteAnswer(JSON.stringify({ ok: false, error: 'no', ...fields }));

describe('the answer of a write', () => {
  it('all changes made is done, with the run id and the ids before and after', () => {
    expect(answer({ done: 1, skipped: [], failed: [], runId: 'r1', changes: [CHANGE] })).toEqual({
      kind: 'written',
      state: 'done',
      runId: 'r1',
      reason: null,
      changes: [{ before: { messageId: 'AAMk-1' }, after: { messageId: 'AAMk-9' } }],
    });
  });

  it('a write that the journal could not record is done, and says that it has no undo', () => {
    expect(answer({ done: 1, changes: [CHANGE], warning: 'the disk is full' })).toMatchObject({ state: 'done', runId: null, reason: 'no undo: the disk is full' });
    expect(answer({ done: 1, changes: [CHANGE] })).toMatchObject({ state: 'done', runId: null, reason: 'no undo: the answer has no run id' });
  });

  it('changes with failed or passed items are partial, with each reason; no change is stayed', () => {
    const failed = [{ target: '/x', reason: 'the mailbox is busy' }];
    const skipped = [{ target: '/y', reason: 'the message moved' }, {}];

    expect(answer({ runId: 'r1', changes: [CHANGE], failed, skipped })).toMatchObject({
      state: 'partial',
      runId: 'r1',
      reason: 'the mailbox is busy; the message moved; an item was passed over',
    });
    expect(answer({ changes: [CHANGE], failed, warning: 'full' })).toMatchObject({ state: 'partial', reason: 'the mailbox is busy; no undo: full' });
    expect(answer({ runId: 'r1', changes: [CHANGE], failed: [{}] })).toMatchObject({ state: 'partial', reason: 'an item failed' });
    expect(answer({ changes: [], skipped: [...skipped, ...skipped] })).toMatchObject({
      state: 'stayed',
      reason: 'the message moved; an item was passed over; the message moved; an item was passed over',
    });
    expect(answer({ changes: [], skipped: [skipped[0]] })).toEqual({ kind: 'written', state: 'stayed', runId: null, reason: 'the message moved', changes: [] });
    expect(answer({ changes: [] })).toMatchObject({ state: 'stayed', reason: 'the write made no change' });
  });

  it('a refusal of Microsoft 365 that the code knows is failed', () => {
    const refusals = [
      'ErrorAccessDenied',
      'accessDenied',
      'Authorization_RequestDenied',
      'Forbidden',
      'ErrorItemNotFound',
      'itemNotFound',
      'NotFound',
      'ErrorInvalidRequest',
      'invalidRequest',
      'BadRequest',
      'ErrorInvalidIdMalformed',
      'TooManyRequests',
      'ApplicationThrottled',
      'activityLimitReached',
      'ErrorQuotaExceeded',
      'Conflict',
      'PreconditionFailed',
    ];
    for (const errorCode of refusals) {
      expect(failure({ error: 'refused', errorCode, source: 'graph' })).toEqual({ kind: 'written', state: 'failed', runId: null, reason: 'refused', changes: [] });
    }
  });

  it('a network error, an error that the code does not know, and an answer that is not JSON are unknown', () => {
    const unknown = { kind: 'written', state: 'unknown', runId: null, changes: [] };

    expect(failure({ error: 'request timed out', source: 'graph' })).toEqual({ ...unknown, reason: 'request timed out' });
    // The tool can create the item and then not read the answer: that is a validation error after the write.
    expect(failure({ error: 'a shape that this CLI cannot read', source: 'validation' })).toEqual({ ...unknown, reason: 'a shape that this CLI cannot read' });
    expect(failure({ error: 'bad gateway', errorCode: 'UnknownError' })).toEqual({ ...unknown, reason: 'bad gateway' });
    for (const text of ['', 'boom', '{"ok":false}', '{"ok":true}', '{"ok":true,"data":{"done":1}}']) {
      const read: unknown = readWriteAnswer(text);
      expect([text, read]).toEqual([text, { ...unknown, reason: 'ask-marcel-office-write gave no answer that the code can read' }]);
    }
  });

  it('a command that is off, and no sign-in, stop the run', () => {
    expect(failure({ error: 'the command is off', errorCode: 'write_command_off' })).toEqual({ kind: 'stopped', message: 'the command is off' });
    expect(failure({ error: 'no token', errorCode: 'not_authenticated' })).toEqual({ kind: 'stopped', message: 'no token' });
  });
});

describe('the commands that the owner turned off', () => {
  it('gives each needed command that is not on; a list that cannot be read gives nothing', () => {
    const commands = [
      { name: 'apply-todo-ops', state: 'on' },
      { name: 'move-mail-message', state: 'off' },
    ];
    const list = JSON.stringify({ ok: true, data: { on: 1, off: 1, commands } });

    expect(commandsOff(list, ['apply-todo-ops'])).toEqual([]);
    expect(commandsOff(list, ['apply-todo-ops', 'move-mail-message', 'create-planner-task'])).toEqual(['move-mail-message', 'create-planner-task']);
    const notRead = ['boom', JSON.stringify({ ok: false, error: 'no' }), JSON.stringify({ ok: true, data: {} }), JSON.stringify({ ok: false, data: { commands } })];
    for (const text of notRead) expect(commandsOff(text, [])).toBeUndefined();
  });
});
