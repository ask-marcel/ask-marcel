import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { CollectSummary } from './collect.ts';
import { createSignedInCollect } from './keep-signed-in.ts';

const CHECK = 'ask-marcel-office-auth login --keep-alive --output=json';
const AT = '2026-12-22T08:00:00.000Z';
const SUMMARY: CollectSummary = { ok: true, startedAt: AT, endedAt: AT, storeBusy: false, sources: [], agentPlugins: [] };

// What the check of the sign-in says, and how many programs it started, when the auth tool answers with this error.
const checkOf = async (error: string, errorCode: string, mayOpenWindow?: boolean): Promise<unknown> => {
  const processes = createProcessesFake({ [CHECK]: ok({ exitCode: 1, output: JSON.stringify({ ok: false, error, errorCode }) }) });
  const places = { workspace: 'work', isStoreBusy: async () => false, collect: async () => ok(SUMMARY) };
  const answer = await createSignedInCollect({ processes, logger: createLoggerFake(), ...places, ...(mayOpenWindow !== undefined && { mayOpenWindow }) })([]);
  return { signIn: answer.ok && answer.value.signIn, started: processes.started.length };
};

describe('a window of the sign-in that nobody and nothing answered', () => {
  it('has a mark, and a check that opened no window has none', async () => {
    const empty = 'The sign-in could not renew itself this time: the page did not answer.';
    const slow = 'The browser did not start in time.';
    const none = 'Microsoft gave no usable answer. No window opened.';

    expect(await checkOf(empty, 'sign_in_not_renewed', true)).toEqual({ signIn: { status: 'not-checked', reason: empty, hadWindow: true }, started: 1 });
    expect(await checkOf(slow, 'browser_launch_timeout')).toEqual({ signIn: { status: 'not-checked', reason: slow, hadWindow: true }, started: 1 });
    expect(await checkOf(none, 'sign_in_not_renewed')).toEqual({ signIn: { status: 'not-checked', reason: none }, started: 1 });
  });

  it('is not followed by another one while it is held: the auth tool does not start, the sources are read, and the answer says why', async () => {
    const reason = 'the last windows of the sign-in brought nothing, so the next one waits some hours';

    expect(await checkOf('not asked', 'sign_in_not_renewed', false)).toEqual({ signIn: { status: 'not-checked', reason }, started: 0 });
  });
});
