import { describe, expect, it } from 'bun:test';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import { copyFromOf, parseStoreSync } from '../domain/store-sync.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import type { LateWorld, Ran, Written } from '../test-helpers/late-world.ts';
import { chosenOf, createLateWorld, HOME } from '../test-helpers/late-world.ts';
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
const HELD = ['Mailbox', 'Calendar'];
const setUp = async (flags: string, outcomes: Outcomes, sync: StoreSync = before, folders: ReadonlyArray<string> = HELD): Promise<StoreSync> => {
  const files = diskOf({ sync, folders, chosen: chosenText({}) });
  const lines = Object.fromEntries(Object.entries(outcomes).map(([line, run]) => [lineOf(line), run]));
  await setupOf(files, lines).wait(WINDOW, flags.split(' '));
  return recordOf(files);
};
const END = '2026-12-01T07:30:00.000Z';
const OLD = { firstDay: '2026-11-24', sources: HELD };

const onDay = (at: number, sync: StoreSync): StoreSync => ({ ...sync, startedAt: `2026-12-0${at}T07:00:00.000Z`, end: { ...end, endedAt: `2026-12-0${at}T07:30:00.000Z` } });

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
    const next = await setUp('--todo-lists all', {}, sync);
    expect(next.earlier).toEqual(OLD);
  });

  it('a source that came in a set-up that failed is noted with its set-up, over more than one of them', async () => {
    const failed = { [PLANS]: ended(1) };
    const one = onDay(1, await setUp(PLANS, failed));
    const two = await setUp(PLANS, failed, one, [...HELD, 'Chats']);
    const three = await setUp(PLANS, failed, onDay(2, two), [...HELD, 'Chats', 'Picks']);

    const [chats, first] = [
      { source: 'Chats', since: one.startedAt },
      { from: one.startedAt, to: '2026-12-01T07:30:00.000Z' },
    ];
    expect(two.earlier).toEqual({ ...OLD, came: [chats], copies: [first] });
    expect(three.earlier).toEqual({
      ...OLD,
      came: [chats, { source: 'Picks', since: '2026-12-02T07:00:00.000Z' }],
      copies: [first, { from: '2026-12-02T07:00:00.000Z', to: '2026-12-02T07:30:00.000Z' }],
    });
    const read = parseStoreSync(JSON.stringify(three));
    expect(read.ok && read.value.earlier).toEqual(three.earlier);
  });

  it('a set-up with no end wrote for 4 hours at most', async () => {
    const next = await setUp(PLANS, {}, { ...before, startedAt: '2026-11-01T07:00:00.000Z', earlier: { ...OLD, sources: ['Mailbox'] }, end: null });

    expect(next.earlier?.copies).toEqual([{ from: '2026-11-01T07:00:00.000Z', to: '2026-11-01T11:00:00.000Z' }]);
  });

  it.each([
    { came: 'Chats' },
    { came: [{ source: 3, since: END }] },
    { came: [{ source: 'Chats', since: 'x' }] },
    { copies: {} },
    { copies: [{ from: 'x', to: END }] },
    { copies: [{ from: END }] },
  ])('a record with %j is no record', (broken) => {
    expect(parseStoreSync(JSON.stringify({ ...before, earlier: { ...OLD, ...broken } })).ok).toBe(false);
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

// The first set-up failed on 1 December and brought the team Sales. A later one ran on 5 December from 07:00 to 07:30.
const [FIRST, SECOND] = ['2026-12-01T07:10:00.000Z', '2026-12-05T07:10:00.000Z'];
const LONG_AGO = '2026-10-01T00:00:00Z';
const later: StoreSync = {
  ...before,
  startedAt: '2026-12-05T07:00:00.000Z',
  earlier: {
    firstDay: '2026-11-24',
    sources: ['Mailbox'],
    came: [{ source: 'Teams/Sales', since: '2026-12-01T07:00:00.000Z' }],
    copies: [{ from: '2026-12-01T07:00:00.000Z', to: END }],
  },
  end: { ...end, ok: true, endedAt: '2026-12-05T07:30:00.000Z' },
};
const post = (name: string): string => `Teams/Sales/General/${name}.md`;
const site = (path: string): string => `SharePoint sites/Offers/${path}.md`;
const added = (path: string, when: string | null, kind = 'added'): Written => ({ path, row: { kind, when } });
const worldOf = async (sync: StoreSync = later): Promise<LateWorld> => {
  const world = createLateWorld();
  await world.sync(FIRST, { notes: [added(post('first'), LONG_AGO)], mails: [] });
  await world.files.writeText(`${HOME}/store-sync.json`, JSON.stringify(sync));
  return world;
};
const sorted = (paths: ReadonlyArray<string>): ReadonlyArray<string> => paths.toSorted((left, right) => left.localeCompare(right));
const markedIn = ({ changes }: Ran): ReadonlyArray<string> => changes.flatMap(({ path = '', maybeOlder }) => (maybeOlder === true ? path : []));

const TASK = ['---', 'task_id: "t1"', 'last_modified: "2026-10-01T00:00:00Z"', '---', '', 'The text.'].join('\n');
const task = (text: string): Written => ({ path: 'To Do/Home/undated/task.md', text, row: null });

describe('the news of a source that came in a set-up that failed, after the next set-up', () => {
  it('what changed is news, and only the older items that a set-up brought are counted', async () => {
    const world = await worldOf();
    await world.run('2026-12-02');
    await world.sync('2026-12-04T09:00:00.000Z', {
      notes: [added(post('new'), '2026-12-04T08:00:00Z'), added(post('edited'), LONG_AGO, 'updated'), added(post('moved in'), LONG_AGO)],
    });
    await world.sync(SECOND, { notes: [added(post('rest'), LONG_AGO), added(post('fresh'), '2026-12-05T06:00:00Z'), added('Teams/North/General/a.md', '2026-12-05T06:00:00Z')] });

    const ran = await world.run('2026-12-05');

    expect([sorted(ran.paths), markedIn(ran), ran.summary.extensionBaseline]).toEqual([['edited', 'fresh', 'moved in', 'new'].map((name) => post(name)), [post('moved in')], 2]);
    // After that run, the source is as each other one.
    const next = await world.run('2026-12-06', { notes: [added(post('moved later'), LONG_AGO)] });
    expect([next.paths, markedIn(next)]).toEqual([[post('moved later')], []]);
  });

  it('with no closed run between the two, the old files of both are counted', async () => {
    const world = createLateWorld();
    await world.sync('2026-11-30T07:00:00.000Z', { mails: [] });
    await world.run('2026-11-30');
    await world.sync(FIRST, { notes: [added(post('first'), LONG_AGO)] });
    await world.files.writeText(`${HOME}/store-sync.json`, JSON.stringify(later));
    await world.sync(SECOND, { notes: [added(post('rest'), LONG_AGO)] });

    const { paths, summary, digest } = await world.run('2026-12-05');

    expect([paths, summary.extensionBaseline]).toEqual([[], 2]);
    expect(digest).toContain('Teams/Sales: 2');
  });

  it('a later set-up that has no end yet counts what it brings too', async () => {
    const world = await worldOf({ ...later, end: null });
    await world.run('2026-12-02');
    await world.sync(SECOND, { notes: [added(post('rest'), LONG_AGO), added(post('fresh'), '2026-12-05T06:00:00Z')] });

    const { paths } = await world.run('2026-12-05');
    expect(paths).toEqual([post('fresh')]);
  });

  it('a task that the sync tool only wrote again stays no news', async () => {
    const world = await worldOf({ ...later, earlier: { ...later.earlier!, came: [{ source: 'To Do/Home', since: '2026-12-01T07:00:00.000Z' }] } });
    await world.sync(FIRST, { notes: [{ ...task(TASK), row: { when: LONG_AGO } }, added(post('first'), LONG_AGO)] });
    await world.run('2026-12-02');
    await world.sync(SECOND, { notes: [task(`${TASK} `), added('Calendar/2026-12-05/a.md', LONG_AGO)] });

    const { paths } = await world.run('2026-12-05');
    expect(paths).toEqual([]);
  });

  it('a source that comes late with the first copy, a task that was only written again and a new source are counted beside it', async () => {
    const world = createLateWorld();
    const chosen = chosenOf([{ kind: 'site', name: 'Offers', since: '2026-12-01', reason: 'failed at list: HTTP 429' }]);
    await world.sync(FIRST, { chosen, notes: [{ ...task(TASK), row: { when: LONG_AGO } }, added(site('Documents/a'), LONG_AGO)], mails: [] });
    await world.run('2026-12-02');
    const earlier = { ...later.earlier!, sources: ['To Do/Home'], came: [{ source: 'SharePoint sites/Offers', since: '2026-12-01T07:00:00.000Z' }] };
    await world.files.writeText(`${HOME}/store-sync.json`, JSON.stringify({ ...later, earlier }));
    const files = ['Documents', 'Plans'].flatMap((library) => [added(site(`${library}/old`), LONG_AGO), added(site(`${library}/new`), '2026-12-05T06:00:00Z')]);
    await world.sync(SECOND, { notes: [...files, task(`${TASK} `), added(post('new source'), LONG_AGO)] });

    const { paths, summary, digest } = await world.run('2026-12-05');

    expect([sorted(paths), summary.extensionBaseline]).toEqual([[site('Documents/new'), site('Plans/new')], 4]);
    expect(digest).toContain('SharePoint sites/Offers: 2');
  });
});
