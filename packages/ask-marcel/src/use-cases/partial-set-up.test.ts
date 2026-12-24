import { describe, expect, it } from 'bun:test';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import { copyFromOf, parseStoreSync } from '../domain/store-sync.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { chosenText, diskOf, end, first, MARKER, setupOf, STORE } from '../test-helpers/first-copy-world.ts';
import type { ProcessError, ProcessRun } from './ports/processes.ts';

// A set-up of older days and new sources, in which one name failed. What came is in the copy: its days, its sources, its news.
const WINDOW = { since: '2026-10-31' };
const before: StoreSync = { ...first, window: { since: '2026-11-24' }, end: { ...end, ok: true, exitCode: 0 } };
const lineOf = (flags: string): string => `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --since 2026-10-31 --yes ${flags}`;
const ended = (exitCode: number): Result<ProcessRun, ProcessError> => ok({ exitCode, output: 'failed at findTeam: HTTP 429' });
const stopped: Result<ProcessRun, ProcessError> = err({ kind: 'timed-out', message: 'stopped' });
const [PLANS, NORTH, SOUTH] = ['--plans all', '--team North', '--team South'];

type Outcomes = Readonly<Record<string, Result<ProcessRun, ProcessError>>>;
const recordOf = (files: FilesFake): StoreSync => JSON.parse(files.written[MARKER] ?? 'null');
const setUp = async (flags: string, outcomes: Outcomes, sync: StoreSync = before): Promise<StoreSync> => {
  const files = diskOf({ sync, folders: ['Mailbox', 'Calendar'], chosen: chosenText({}) });
  const lines = Object.fromEntries(Object.entries(outcomes).map(([line, run]) => [lineOf(line), run]));
  await setupOf(files, lines).wait(WINDOW, flags.split(' '));
  return recordOf(files);
};
const OLD = { firstDay: '2026-11-24', sources: ['Mailbox', 'Calendar'] };

describe('a set-up in which one name failed and the rest came', () => {
  it.each([
    ['a wrong or busy name', `${PLANS} ${NORTH}`, { [NORTH]: ended(1) }],
    ['one of two names of a kind', `${PLANS} ${NORTH} ${SOUTH}`, { [NORTH]: ended(1) }],
    ['one of two names, with no other source', `${NORTH} ${SOUTH}`, { [NORTH]: ended(1) }],
    ['a name that another sync kept out', `${PLANS} ${NORTH}`, { [NORTH]: ended(4) }],
    ['a name that the limit of time stopped', `${PLANS} ${NORTH}`, { [NORTH]: stopped }],
  ])('%s: the copy has the older days, and the next set-up takes the sources that came as known', async (_what, flags, outcomes) => {
    const sync = await setUp(flags, outcomes);

    expect(sync).toMatchObject({ earlier: OLD, end: { ok: false, hasCopied: true } });
    expect(copyFromOf(sync)).toBe('2026-10-31');

    const next = await setUp('--todo-lists all', {}, sync);
    expect(next.earlier).toEqual({ firstDay: '2026-10-31', sources: ['Mailbox', 'Calendar'] });
  });

  it.each([
    ['the run with no name failed', `${PLANS} ${NORTH}`, { [PLANS]: ended(1) }],
    ['the run with no name was stopped', `${PLANS} ${NORTH}`, { [PLANS]: stopped }],
    ['each name failed', `${NORTH} ${SOUTH}`, { [NORTH]: ended(1), [SOUTH]: ended(1) }],
  ])('when %s, the copy can have its older days only in part: the state of before counts', async (_what, flags, outcomes) => {
    const sync = await setUp(flags, outcomes);

    expect(sync.end).not.toHaveProperty('hasCopied');
    expect(copyFromOf(sync)).toBe('2026-11-24');
    const next = await setUp('--todo-lists all', {}, { ...sync, earlier: { firstDay: '2026-11-24', sources: ['Mailbox'] } });
    expect(next.earlier).toEqual({ firstDay: '2026-11-24', sources: ['Mailbox'] });
  });

  it('a record with another word there is one of a set-up that failed', () => {
    const read = parseStoreSync(JSON.stringify({ ...before, earlier: OLD, end: { ...end, hasCopied: 'yes' } }));

    expect(read.ok && read.value.end).toEqual(end);
  });

  it('a set-up that ended well says nothing more than that', async () => {
    const sync = await setUp(`${PLANS} ${NORTH}`, { [PLANS]: ended(3), [NORTH]: ended(0) });

    expect(sync.end?.ok).toBe(true);
    expect(sync.end).not.toHaveProperty('hasCopied');
  });
});
