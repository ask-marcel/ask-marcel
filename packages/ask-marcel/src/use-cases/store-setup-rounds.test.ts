import { describe, expect, it } from 'bun:test';
import { err, ok } from '../domain/result.ts';
import type { Result } from '../domain/result.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { chosenText, collectOn, deps, diskOf, end, first, HOME, MARKER, namesOf, NOW, STORE, UPDATE } from '../test-helpers/first-copy-world.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import type { ProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { ProcessError, ProcessRun } from './ports/processes.ts';
import type { StoreSetup, StoreSetupSummary } from './store-setup.ts';
import { createStoreSetup } from './store-setup.ts';

const WINDOW = { sinceDays: 3 };
const LIMIT = 14_400_000;
const lineOf = (flags: string): string => `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --since-days 3 --yes ${flags}`;
const ended = (exitCode: number, output = ''): Result<ProcessRun, ProcessError> => ok({ exitCode, output });

const setupWith = (files: FilesFake, processes: ProcessesFake, step = 0): StoreSetup =>
  createStoreSetup({ ...deps(files, processes), clock: createClockFake(NOW, step), reader: createStoreFake({}), pid: 100, self: ['ask-marcel'] });
const linesOf = ({ started }: ProcessesFake): ReadonlyArray<string> => started.map(({ command }) => command.join(' '));
const recordOf = (files: FilesFake): StoreSync => JSON.parse(files.written[MARKER] ?? 'null');

type Told = { readonly summary: StoreSetupSummary | undefined; readonly lines: ReadonlyArray<string>; readonly files: FilesFake };
const setUp = async (
  flags: string,
  outcomes: Parameters<typeof createProcessesFake>[0] = {},
  files = diskOf({ folders: ['Mailbox', 'Teams'], chosen: chosenText({}) })
): Promise<Told> => {
  const processes = createProcessesFake(outcomes);
  const summary = await setupWith(files, processes).wait(WINDOW, flags.split(' '));
  return { summary: summary.ok ? summary.value : undefined, lines: linesOf(processes), files };
};

const MAIL = '--mailbox';
const NORTH = '--team North';
const TWO = `${MAIL} ${NORTH} --team South`;
const THREE = `${TWO} --team West`;

describe('a set-up that names more than one source of a kind', () => {
  it('runs the sync tool first with all the flags that have no name, and then one time for each name', async () => {
    const teams = await setUp('--mailbox --team North --team South --sites all --team West --plan Offsite');
    expect(teams.lines).toEqual([lineOf('--mailbox --sites all'), lineOf(NORTH), lineOf('--team South'), lineOf('--team West'), lineOf('--plan Offsite')]);
    expect(teams.summary).toEqual({
      ok: true,
      startedAt: NOW,
      seconds: 0,
      ...WINDOW,
      sources: ['--mailbox', '--team', 'North', '--team', 'South', '--sites', 'all', '--team', 'West', '--plan', 'Offsite'],
      lastLine: '',
    });
  });

  it('a site by its id and one by its address are two names of one kind, and the same name twice is one', async () => {
    const sites = await setUp('--site-id x1 --site-url https://contoso.example/sites/offers');
    const same = await setUp('--team North --plan Offsite --team North');

    expect(sites.lines).toEqual([lineOf('--site-id x1'), lineOf('--site-url https://contoso.example/sites/offers')]);
    expect(same.lines).toEqual([lineOf('--team North'), lineOf('--plan Offsite')]);
  });

  it('a wrong first name does not hold the mail', async () => {
    const wrong = { [lineOf('--team Nroth')]: ended(1, 'no team is named Nroth') };
    const { summary, lines } = await setUp('--team Nroth --team South --mailbox', wrong);

    expect(lines).toEqual([lineOf(MAIL), lineOf('--team Nroth'), lineOf('--team South')]);
    expect(summary).toMatchObject({ ok: false, lastLine: 'no team is named Nroth' });
    expect(summary?.notCopied?.map(({ source }) => source)).toEqual(['Nroth']);
  });

  it('the end and the seconds are of the last run, also when a run in the middle failed', async () => {
    const processes = createProcessesFake({ [lineOf(NORTH)]: ended(1, 'no team is named North') });
    const files = diskOf({ folders: ['Mailbox', 'Teams'], chosen: chosenText({}) });
    const summary = await setupWith(files, processes, 600).wait(WINDOW, TWO.split(' '));

    expect(summary).toMatchObject({ ok: true, value: { ok: false, seconds: 1800, lastLine: 'no team is named North' } });
    expect(recordOf(files).end).toMatchObject({ endedAt: '2026-11-30T08:30:00.000Z', exitCode: 1 });
  });

  it('a wrong name does not hold the names after it, and the summary and the record give its reason', async () => {
    const { summary, lines, files } = await setUp(THREE, {
      [lineOf(NORTH)]: ended(3, 'The run left 2 items behind.\n'),
      [lineOf('--team South')]: ended(1, 'Teams\nno team is named South\n'),
      [lineOf('--team West')]: ended(0, 'Teams: 12 converted.\n'),
    });

    expect(lines).toEqual([lineOf(MAIL), lineOf(NORTH), lineOf('--team South'), lineOf('--team West')]);
    expect(summary).toMatchObject({ ok: false, lastLine: 'no team is named South' });
    expect(summary?.notCopied?.map(({ source }) => source)).toEqual(['South']);
    expect(recordOf(files)).toMatchObject({ sources: THREE.split(' '), end: { ok: false, exitCode: 1, lastLine: 'no team is named South' } });
    expect(await collectOn(files)).toEqual([UPDATE, `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --yes --team South`]);
  });

  it('when each run is done, the line of a run that left something behind goes before the last one', async () => {
    const left = await setUp(TWO, { [lineOf(NORTH)]: ended(3, 'The run left 2 items behind.'), [lineOf('--team South')]: ended(0, 'Teams: 12 converted.') });
    const clean = await setUp(TWO, { [lineOf(NORTH)]: ended(0, 'Teams: 7 converted.'), [lineOf('--team South')]: ended(0, 'Teams: 12 converted.') });

    expect(left.summary).toMatchObject({ ok: true, lastLine: 'The run left 2 items behind.' });
    expect(recordOf(left.files).end).toMatchObject({ ok: true, exitCode: 3 });
    expect(clean.summary?.lastLine).toBe('Teams: 12 converted.');
    expect(recordOf(clean.files).end).toMatchObject({ ok: true, exitCode: 0 });
  });

  it('another sync that takes the store between two runs ends the set-up, and the next collect asks for what is left', async () => {
    const before: StoreSync = { ...first, end: { ...end, ok: true, exitCode: 0 } };
    const disk = diskOf({ sync: before, folders: ['Mailbox', 'Calendar', 'To Do', 'Chats', 'Teams'], chosen: chosenText({}) });
    const { summary, lines, files } = await setUp(THREE, { [lineOf('--team South')]: ended(4, 'delete .sync.lock') }, disk);

    expect(lines).toEqual([lineOf(MAIL), lineOf(NORTH), lineOf('--team South')]);
    expect(summary?.ok).toBe(false);
    expect(summary?.lastLine).toStartWith('another copy of Microsoft 365 runs now.');
    // The first runs did their work, so the record of the sync before does not come back.
    expect(recordOf(files)).toMatchObject({ sources: THREE.split(' '), end: { ok: false, exitCode: 4 } });
    expect(await namesOf(files)).toEqual(['South', 'West']);
  });

  it('a set-up that the store refused from the start keeps the record of the sync before it, and runs no other name', async () => {
    const disk = diskOf({ sync: first, folders: ['Mailbox'] });
    const { lines, files } = await setUp(TWO, { [lineOf(MAIL)]: ended(4) }, disk);

    expect(lines).toEqual([lineOf(MAIL)]);
    expect(recordOf(files)).toEqual(first);
  });

  it('all the runs together have the limit of 4 hours, and a run that was stopped at it is the last one', async () => {
    const processes = createProcessesFake({ [lineOf('--team South')]: err({ kind: 'timed-out', message: 'stopped after 7200 seconds' }) });
    const files = diskOf({ folders: ['Mailbox', 'Teams'], chosen: chosenText({}) });
    const summary = await setupWith(files, processes, 3600).wait(WINDOW, THREE.split(' '));

    expect(processes.started.map(({ timeoutMs }) => timeoutMs)).toEqual([LIMIT, LIMIT - 3_600_000, LIMIT - 7_200_000]);
    expect(summary).toMatchObject({ ok: true, value: { ok: false, seconds: 10_800, lastLine: 'stopped after 7200 seconds' } });
    expect(await namesOf(files)).toEqual(['South', 'West']);

    // A first run that ended just before the limit leaves no time, and a limit below zero is none at all.
    const late = createProcessesFake();
    await setupWith(diskOf({}), late, 20_000).wait(WINDOW, TWO.split(' '));
    expect(late.started.map(({ timeoutMs }) => timeoutMs)).toEqual([LIMIT, 1, 1]);
  });

  it('the process of a set-up in the background does the same', async () => {
    const processes = createProcessesFake();
    const files = diskOf({ folders: ['Mailbox', 'Teams'], chosen: chosenText({}) });
    const setup = setupWith(files, processes);
    await setup.background(WINDOW, TWO.split(' '));
    await setup.child(WINDOW, TWO.split(' '), NOW);

    expect(processes.detached.map(({ command }) => command.join(' '))).toEqual([expect.stringContaining(TWO)]);
    expect(linesOf(processes)).toEqual([lineOf(MAIL), lineOf(NORTH), lineOf('--team South')]);
    expect(recordOf(files)).toMatchObject({ sources: TWO.split(' '), end: { ok: true, exitCode: 0 } });
  });

  it('the choice of every To Do list counts as given when its own run is done, whatever the runs after it do', async () => {
    const given = `${HOME}/todo-lists.json`;
    const lists = '--todo-lists all';
    const kept = await setUp(`${lists} ${NORTH} --team South`, { [lineOf('--team South')]: ended(1) });
    const lost = await setUp(`${lists} ${NORTH} --team South`, { [lineOf(lists)]: ended(1) });

    expect(kept.files.written).toHaveProperty([given]);
    expect(lost.files.written).not.toHaveProperty([given]);
  });
});

describe('a command line that the sync tool refuses', () => {
  it('store-setup gives the reason, which is before the help text, and not the end of that text', async () => {
    const refused = '\n--team takes one team, and this command gives it more than once\n\nUsage: ask-marcel-office-sync\n  --help, -h   print this and do nothing else\n';
    const { summary, files } = await setUp(NORTH, { [lineOf(NORTH)]: ended(2, refused) });

    expect(summary).toMatchObject({ ok: false, lastLine: '--team takes one team, and this command gives it more than once' });
    expect(recordOf(files).end).toMatchObject({ exitCode: 2, lastLine: '--team takes one team, and this command gives it more than once' });
  });
});
