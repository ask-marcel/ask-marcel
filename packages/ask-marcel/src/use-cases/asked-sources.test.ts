import { describe, expect, it } from 'bun:test';
import { err, ok } from '../domain/result.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createCollect } from './collect.ts';
import { firstCopyAt } from './first-copy.ts';
import type { ProcessRun } from './ports/processes.ts';
import type { Seed } from '../test-helpers/first-copy-world.ts';
import {
  HOME,
  STORE,
  ASKED,
  NOW,
  UPDATE,
  end,
  first,
  chosenText,
  diskOf,
  collectOn,
  setupOf,
  namesOf,
  markOf,
  askOf,
  CHOSEN,
  deps,
  setUp,
} from '../test-helpers/first-copy-world.ts';

describe('the sources of a set-up that the sync tool did not take', () => {
  const TEAMS = ['--teams', 'all', '--team', 'Sales'];
  const teamsRun = `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --since-days 3 --yes --teams all`;
  const whole: Seed = {
    sync: { ...first, end: { ...end, ok: true, exitCode: 0 } },
    // A team is there, so the folder of the teams proves nothing.
    folders: ['Mailbox', 'Calendar', 'To Do', 'Chats', 'Teams'],
    chosen: chosenText({ sources: [{ kind: 'team', name: 'North' }] }),
  };
  const missed = ['North', 'every team', 'Sales'];
  // The source with a name of its own has a run of its own.
  const ASK = [askOf('--teams all'), askOf('--team Sales')] as const;

  it('a set-up that the store refused is asked for in the next collect, and only until a sync took it', async () => {
    const held = { [teamsRun]: ok({ exitCode: 4, output: 'the store is held' }) };
    const files = diskOf(whole);

    const summary = await setupOf(files, held).wait({ sinceDays: 3 }, TEAMS);

    expect(summary.ok && summary.value.notCopied?.map(({ source }) => source)).toEqual(missed);
    expect(await namesOf(files)).toEqual(missed);
    // The store is held at that moment too.
    expect(await collectOn(files, { [ASK[0]]: ok({ exitCode: 4, output: '' }), [ASK[1]]: ok({ exitCode: 4, output: '' }) })).toEqual([UPDATE, ...ASK]);
    expect(await namesOf(files)).toEqual(missed);
    expect(await collectOn(files, { [ASK[0]]: ok({ exitCode: 3, output: '' }) })).toEqual([UPDATE, ...ASK]);
    expect(await namesOf(files)).toEqual(['North']);
    expect(await collectOn(files)).toEqual([UPDATE]);
  });

  it('the same for a set-up in the background, for a program that did not start and for one that a crash stopped', async () => {
    const background = diskOf(whole);
    await setupOf(background).background({ sinceDays: 3 }, TEAMS);
    // A crash before the end: only the record says what was asked for.
    expect(await namesOf(background)).toEqual(missed);
    expect(await collectOn(background)).toEqual([UPDATE, ...ASK]);
    expect(await collectOn(background)).toEqual([UPDATE]);

    const held = diskOf(whole);
    await setupOf(held).background({ sinceDays: 3 }, TEAMS);
    await setupOf(held, { [teamsRun]: ok({ exitCode: 4, output: '' }) }).child({ sinceDays: 3 }, TEAMS, NOW);
    expect(await namesOf(held)).toEqual(missed);

    const absent = diskOf(whole);
    await setupOf(absent, { [teamsRun]: err({ kind: 'not-started', message: 'no such program' }) }).wait({ sinceDays: 3 }, TEAMS);
    expect(await collectOn(absent)).toEqual([UPDATE, ...ASK]);
  });

  it('the time of the first question is kept, of a set-up that was refused and of one that a crash stopped', async () => {
    const [refused, crashed] = [diskOf(whole), diskOf(whole)];
    await setupOf(refused, { [teamsRun]: ok({ exitCode: 4, output: '' }) }).wait({ sinceDays: 3 }, TEAMS);
    await setupOf(crashed).background({ sinceDays: 3 }, TEAMS);
    await setupOf(crashed).wait({ sinceDays: 3 }, ['--notebooks', 'all']);

    const kept = [refused, crashed].map((files) => JSON.parse(files.written[ASKED] ?? '').since);
    expect(kept).toMatchObject([{ '--teams all': NOW }, { '--teams all': NOW }]);
  });

  it('a sync that stopped took what its list names and what has a folder now', async () => {
    const files = diskOf({ ...whole, chosen: chosenText({ asked: [{ kind: 'team', name: 'every team', ask: { every: ['team'] } }] }) });
    const failed = ok({ exitCode: 1, output: 'HTTP 429' });
    await setupOf(files, { [teamsRun]: failed, [teamsRun.replace('--teams all', '--team Sales')]: failed }).wait({ sinceDays: 3 }, TEAMS);
    // Perhaps a wrong name stopped it, so the source with a name is asked for one time more.
    expect(await namesOf(files)).toEqual(['every team', 'Sales']);
    expect(await collectOn(files)).toEqual([UPDATE, ASK[1]]);
    expect(await namesOf(files)).toEqual(['every team']);
    expect(await collectOn(files)).toEqual([UPDATE]);

    const copied = diskOf({ ...whole, chosen: chosenText({}) });
    await setupOf(copied, { [teamsRun]: err({ kind: 'timed-out', message: 'stopped' }) }).wait({ sinceDays: 3 }, TEAMS);
    expect(await namesOf(copied)).toEqual(['Sales']);
  });

  it('the list names a source by its name, its id or what was asked for', async () => {
    const entries = [{ name: 'Sales' }, { name: 'Sales team', id: 'Sales' }, { name: 'a team', ask: { teamId: 'Sales' } }, { kind: 'group', name: 'Sales' }, { name: 'North' }];
    const found = await Promise.all(
      entries.map(async (entry) => {
        const files = diskOf({ ...whole, chosen: chosenText({ sources: [{ kind: 'team', ...entry }] }), texts: { [ASKED]: markOf(['--team', 'Sales']) } });
        const started = await collectOn(files);
        return started.length;
      })
    );

    expect(found).toEqual([1, 1, 1, 2, 2]);
  });

  it('a source with a wrong name is asked for one time more, and then no longer', async () => {
    const files = diskOf({ sync: first, folders: ['Mailbox'], texts: { [ASKED]: markOf(['--team', 'Slaes'], ['--teams', 'all']) } });
    const wrong = { [askOf('--teams all')]: ok({ exitCode: 1, output: 'HTTP 429' }), [askOf('--team Slaes')]: ok({ exitCode: 1, output: 'no team Slaes' }) };

    expect(await collectOn(files, wrong)).toEqual([UPDATE, askOf('--teams all'), askOf('--team Slaes')]);
    expect(await collectOn(files)).toEqual([UPDATE, askOf('--teams all')]);
  });

  it('each source that has a name of its own has words for the owner', async () => {
    const named = [
      ['--team', 'Sales'],
      ['--todo-list', 'Home'],
      ['--notebook', 'Ideas'],
      ['--plan', 'Offsite'],
      ['--lists', 'Offers'],
      ['--site-url', 'https://contoso.example/sites/offers'],
      ['--site-id', 'x1'],
      ['--group-id', 'x2'],
      ['--chat', 'x3'],
    ];
    const files = diskOf({ sync: first, folders: ['Mailbox'], texts: { [ASKED]: markOf(...named, ['--no-such-flag', 'x'], ['--team'], ['Sales']) } });

    expect(await namesOf(files)).toEqual([
      'Sales',
      'Home',
      'Ideas',
      'Offsite',
      'Offers',
      'https://contoso.example/sites/offers',
      'one SharePoint site',
      'one group inbox',
      'one chat',
    ]);
    const chat = diskOf({
      sync: first,
      folders: ['Mailbox'],
      chosen: chosenText({ sources: [{ kind: 'chats', name: 'Chats (x3)' }] }),
      texts: { [ASKED]: markOf(['--chat', 'x3']) },
    });
    expect(await namesOf(chat)).toEqual(['Chats (x3)']);
    const site = diskOf({
      sync: first,
      folders: ['Mailbox'],
      chosen: chosenText({ sources: [{ kind: 'site', id: 'x1', name: 'Offers' }] }),
      texts: { [ASKED]: markOf(['--site-id', 'x1']) },
    });
    expect(await namesOf(site)).toEqual(['Offers']);
  });

  it('a file of these sources that is damaged is no such file: the record says what an older sync tool forgot', async () => {
    for (const text of ['{"waiting":', '{"waiting":[]}', '{"waiting":7,"settled":"x"}']) {
      expect(await namesOf(diskOf({ sync: first, folders: ['Mailbox', 'To Do', 'Chats'], texts: { [ASKED]: text } }))).toEqual(['Calendar']);
    }
    const parts = diskOf({ sync: first, folders: ['Mailbox'], texts: { [ASKED]: '{"waiting":[7,["--calendar",7],["--calendar"]],"settled":"x"}' } });
    expect(await namesOf(parts)).toEqual(['Calendar']);
  });

  it('what an older sync tool forgot before a later set-up is not lost with its record', async () => {
    const files = diskOf({ sync: first, folders: ['Mailbox', 'To Do', 'Chats'], texts: { [`${HOME}/todo-lists.json`]: '{}' } });
    await setupOf(files).wait({ sinceDays: 3 }, ['--notebooks', 'all']);

    expect(await namesOf(files)).toEqual(['Calendar']);
    expect(await collectOn(files)).toEqual([UPDATE, askOf('--calendar')]);
    expect(await collectOn(files)).toEqual([UPDATE]);
  });
});

const rowsOf = async (files: FilesFake, end: ProcessRun): Promise<ReadonlyArray<string>> => {
  const processes = createProcessesFake({ [askOf('--team Slaes')]: ok(end), [askOf('--team Sales')]: ok(end) });
  const collected = await createCollect(deps(files, processes))([]);
  return collected.ok ? collected.value.sources.map((row) => [row.source, row.status, 'reason' in row ? row.reason : ''].join(' ').trim()) : [];
};
const waiting = (chosen?: string): FilesFake =>
  diskOf({ sync: first, folders: ['Mailbox'], ...(chosen !== undefined && { chosen }), texts: { [ASKED]: markOf(['--team', 'Slaes'], ['--team', 'Sales']) } });

// The rows of the collect that asks for the team Slaes, when the program does not end well.
const rowsAfter = async (kind: 'timed-out' | 'not-started'): Promise<unknown> => {
  const processes = createProcessesFake({ [askOf('--team Slaes')]: err({ kind, message: 'no end after 30 minutes' }) });
  const files = waiting(chosenText({ sources: [{ kind: 'team', name: 'Sales' }] }));
  const collected = await createCollect(deps(files, processes))([]);
  return collected.ok ? collected.value.sources.slice(1) : undefined;
};

describe('a set-up with a wrong name', () => {
  const [store, wrong] = ['ask-marcel-office-sync done', { exitCode: 1, output: 'one\nno team you belong to is that' }];

  it('the collect names each source that the sync tool does not find, one time, and none that it takes', async () => {
    const files = waiting(chosenText({ sources: [{ kind: 'team', name: 'North' }] }));

    // Another copy holds the store: nothing is known of the names.
    expect(await rowsOf(files, { exitCode: 4, output: '' })).toEqual([store]);
    expect(await rowsOf(files, wrong)).toEqual([
      store,
      'the first copy of Slaes failed exit code 1: no team you belong to is that',
      'the first copy of Sales failed exit code 1: no team you belong to is that',
    ]);
    expect(await rowsOf(files, wrong)).toEqual([store]);
    expect(await rowsOf(waiting(), { exitCode: 3, output: '' })).toEqual([store]);
  });

  it('a run that goes over its time limit gives its own reason, and one that does not start has no such row', async () => {
    expect(await rowsAfter('timed-out')).toEqual([{ source: 'the first copy of Slaes', status: 'failed', seconds: 0, reason: 'no end after 30 minutes' }]);
    expect(await rowsAfter('not-started')).toEqual([]);
  });

  it('a source that the sync tool wrote into its list has no such row', async () => {
    const files = waiting(chosenText({ asked: [] }));
    const processes = createProcessesFake({ [askOf('--team Slaes')]: ok(wrong) });
    const run: typeof processes.run = async (command, options) => {
      if (command.includes('Slaes')) await files.writeText(CHOSEN, chosenText({ sources: [{ kind: 'team', name: 'Slaes' }] }));
      return processes.run(command, options);
    };

    const collected = await createCollect({ ...deps(files, createProcessesFake()), processes: { ...processes, run } })([]);

    expect(collected.ok && collected.value.sources.map(({ source }) => source)).toEqual(['ask-marcel-office-sync']);
  });

  it('a list that the sync tool began to copy has no such row', async () => {
    const files = diskOf({ sync: first, folders: ['Mailbox', 'Teams'], texts: { [ASKED]: markOf(['--teams', 'all']) } });
    const processes = createProcessesFake({ [askOf('--teams all')]: ok({ exitCode: 1, output: 'HTTP 429' }) });

    const collected = await createCollect(deps(files, processes))([]);

    expect(processes.started).toHaveLength(2);
    expect(collected.ok && collected.value.sources).toHaveLength(1);
  });

  it('while the first set-up runs, its sources still come by themselves', async () => {
    const files = diskOf({ sync: { ...first, end: null } });

    const { missing } = await firstCopyAt({ files, store: STORE, home: HOME });

    expect(missing.map(({ reason }) => reason)).toEqual(['', '', '', '']);
  });

  it('a set-up that stopped before it had one source does not go on by itself, and its output says so', async () => {
    const files = diskOf({});

    const summary = await setUp(files, 1, 'no team you belong to is Slaes');

    const reasons = new Set(summary?.notCopied?.map(({ reason }) => reason));
    expect([...reasons]).toEqual(['the set-up of the copy stopped before it began. It must start again.']);
  });
});
