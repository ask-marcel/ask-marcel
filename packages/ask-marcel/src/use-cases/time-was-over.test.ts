import { describe, expect, it } from 'bun:test';
import { failedRowsIn } from '../domain/failed-source.ts';
import { lastTryReason, plainReason } from '../domain/plain-reason.ts';
import type { Plugin } from '../domain/plugin.ts';
import { err, ok } from '../domain/result.ts';
import { hasNewProblem, isSmallKindFailing } from '../domain/small-fetch.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createCollect } from './collect.ts';

// An update that has no time left, or that is stopped, and what the owner reads then.
const row = (item: string, message: string): string =>
  JSON.stringify({ version: 1, source_kind: 'mailbox', source: 'Mailbox', list: 'failed', place: null, day: null, item, message });
const NO_TIME = 'there was not enough time for all of it in one update. Ask Marcel tries again by itself.';
const [HOME, STORE, NOW] = ['work/.marcel', 'work/.marcel/store', '2026-11-17T08:00:00.000Z'];

describe('a source with no time left', () => {
  it.each([
    'its time in this run was over, at 3/40, reading message 98 of 275, so this source stopped here. What is saved stays, and the next run goes on from there',
    'the time of this run was over before this source began. The next run goes on',
  ])('says so in plain words: %s', (reason) => {
    expect(failedRowsIn(row('Mailbox', `failed at time: ${reason}`))).toEqual([{ kind: 'mailbox', source: 'Mailbox', reason }]);
    expect(plainReason(reason)).toBe(NO_TIME);
    expect(lastTryReason(reason)).toBe('there was not enough time for all of it in one update. Ask for it again.');
  });

  it('is the mailbox as a whole when no folder was read, with its own cause', () => {
    const none = row('Mailbox', 'no folder was read, so new mail is missing, and the next run asks again: throttled: too many requests');

    expect(failedRowsIn(none)).toEqual([{ kind: 'mailbox', source: 'Mailbox', reason: 'throttled: too many requests' }]);
    expect(isSmallKindFailing(none)).toBe(true);
    expect(failedRowsIn(row('Mailbox', 'later: no folder was read, so new mail is missing, and the next run asks again: x'))).toEqual([]);
  });
});

describe('mail that waits, for the small update of a plan', () => {
  const waiting = (item: string, sign: Readonly<Record<string, unknown>>): string => JSON.stringify({ ...(JSON.parse(row(item, 'later')) as object), ...sign });
  const other = row('thread A', 'transient: timeout');

  it.each(['conversation', 'file'])('is no new problem when a conversation is partly read, and another one beside it is: %s', (waits) => {
    const half = waiting('thread Page changed', { waits });

    expect(hasNewProblem(half, '')).toBe(false);
    expect(hasNewProblem([half, other].join('\n'), '')).toBe(true);
    expect(hasNewProblem([half, other].join('\n'), other)).toBe(false);
  });

  it('is one when the update did not come to it, and the last complete one did', () => {
    const folders = (count: number): string => waiting(`${count} folders`, { waits: 'not-read', count, what: 'folders' });
    const mails = waiting('40 conversations', { waits: 'not-read', count: 40, what: 'conversations' });

    expect(hasNewProblem(folders(5), '')).toBe(true);
    expect(hasNewProblem(folders(5), mails)).toBe(true);
    expect(hasNewProblem(folders(5), folders(30))).toBe(false);
  });

  it('is one with no sign of the sync tool, as before', () => {
    expect(hasNewProblem(waiting('thread Page changed', { waits: true }), '')).toBe(true);
    expect(hasNewProblem(waiting('thread Page changed', {}), '')).toBe(true);
  });
});

describe('an update that is stopped at its limit', () => {
  const stopped = { kind: 'timed-out', message: 'stopped after 2040 seconds', output: 'still: 2026-11-17T08:30:00.000Z mailbox 3/40, reading message 37 of 275\n' } as const;
  const reasonAfter = async (error: Parameters<typeof err>[0]): Promise<unknown> => {
    const files = createFilesFake({ entries: { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: NOW }] } });
    const processes = createProcessesFake({ [`ask-marcel-office-sync update --out ${STORE} --keep-runs 30`]: err(error as typeof stopped) });
    const collect = createCollect({
      files,
      processes,
      clock: createClockFake(NOW, 1),
      logger: createLoggerFake(),
      store: STORE,
      workspace: 'work',
      marker: `${HOME}/store-sync.json`,
      home: HOME,
    });
    const none: ReadonlyArray<Plugin> = [];
    const made = await collect(none);
    return made.ok ? [made.value.ok, made.value.sources[0]] : made;
  };

  it('names the source and the item, and the plan says it in plain words', async () => {
    const reason = 'stopped after 2040 seconds, while it read your mail, at 3/40, reading message 37 of 275';

    expect(await reasonAfter(stopped)).toEqual([false, expect.objectContaining({ status: 'failed', reason })]);
    expect(plainReason(reason)).toBe('the update took too long and was stopped. What was read stays. Ask Marcel tries again by itself.');
    expect(plainReason('the browser stopped after 5 seconds')).toBe(plainReason('something else'));
  });

  it('that printed nothing says only its time', async () => {
    expect(await reasonAfter({ kind: 'timed-out', message: 'stopped after 2040 seconds' })).toEqual([false, expect.objectContaining({ reason: 'stopped after 2040 seconds' })]);
  });
});

const NOTE = 'some mail waits for the next update: `changes` names it';
const waits = JSON.stringify({ ...(JSON.parse(row('40 conversations', 'not read yet')) as object), waits: 'not-read', count: 40, what: 'conversations' });
const [BEFORE, LATER] = ['2026-11-17T07:00:00.000Z', '2026-11-17T08:01:00.000Z'];
const problemsOf = (time: string): string => `${STORE}/_runs/${time.replaceAll(':', '-')}/problems.jsonl`;
// The disk as the update leaves it, and the update itself.
const storeRowAfter = async (command: string, last: Readonly<Record<string, string>>, problems: Readonly<Record<string, string>>): Promise<unknown> => {
  const files = createFilesFake({
    entries: { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: NOW }] },
    texts: { [`${STORE}/.last-update.json`]: JSON.stringify(last), ...problems },
  });
  const processes = createProcessesFake({ [`ask-marcel-office-sync update --out ${STORE} --keep-runs 30${command}`]: ok({ exitCode: 3, output: '' }) });
  const deps = { files, processes, clock: createClockFake(NOW, 1), logger: createLoggerFake(), store: STORE, workspace: 'work', marker: `${HOME}/store-sync.json`, home: HOME };
  const made = await createCollect(deps)([]);
  return made.ok ? [made.value.ok, made.value.sources, made.value.restAsOf] : made;
};
const rowWith = (note: Readonly<Record<string, string>>): unknown => [{ source: 'ask-marcel-office-sync', status: 'done', seconds: expect.any(Number), ...note }];

describe('the row of the store in a collect that leaves some mail', () => {
  it('says that it is not complete, and the run goes on', async () => {
    const last = { at: LATER, last_run: LATER };

    expect(await storeRowAfter('', last, { [problemsOf(LATER)]: waits })).toEqual([true, rowWith({ notComplete: NOTE }), undefined]);
  });

  it('is only done after another small failure, and with no known update', async () => {
    const other = row('thread A', 'transient: timeout');

    expect(await storeRowAfter('', { at: LATER, last_run: LATER }, { [problemsOf(LATER)]: other })).toEqual([true, rowWith({}), undefined]);
    expect(await storeRowAfter('', {}, {})).toEqual([true, rowWith({}), undefined]);
  });

  it('says what a small update left, not what the complete one before it left', async () => {
    const small = ' --only mailbox,calendar,chats,todo --time-limit 8';
    const last = { at: BEFORE, last_run: LATER };

    expect(await storeRowAfter(small, last, { [problemsOf(BEFORE)]: waits, [problemsOf(LATER)]: waits })).toEqual([true, rowWith({ notComplete: NOTE }), BEFORE]);
    expect(await storeRowAfter(small, last, { [problemsOf(BEFORE)]: waits, [problemsOf(LATER)]: '' })).toEqual([true, rowWith({}), BEFORE]);
  });
});
