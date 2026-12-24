import { describe, expect, it } from 'bun:test';
import { err, ok } from '../domain/result.ts';
import type { Seed } from '../test-helpers/first-copy-world.ts';
import { HOME, STORE, ASKED, NOW, UPDATE, end, first, chosenText, diskOf, collectOn, setupOf, namesOf, markOf, askOf } from '../test-helpers/first-copy-world.ts';

describe('the sources of a set-up that the sync tool did not take', () => {
  const TEAMS = ['--teams', 'all', '--team', 'Sales'];
  const teamsRun = `ask-marcel-office-sync --out ${STORE} --keep-runs 30 --since-days 3 --yes ${TEAMS.join(' ')}`;
  const whole: Seed = {
    sync: { ...first, end: { ...end, ok: true, exitCode: 0 } },
    // A team is there, so the folder of the teams proves nothing.
    folders: ['Mailbox', 'Calendar', 'To Do', 'Chats', 'Teams'],
    chosen: chosenText({ sources: [{ kind: 'team', name: 'North' }] }),
  };
  const missed = ['North', 'every team', 'Sales'];
  const ASK = askOf(TEAMS.join(' '));

  it('a set-up that the store refused is asked for in the next collect, and only until a sync took it', async () => {
    const held = { [teamsRun]: ok({ exitCode: 4, output: 'the store is held' }) };
    const files = diskOf(whole);

    const summary = await setupOf(files, held).wait({ sinceDays: 3 }, TEAMS);

    expect(summary.ok && summary.value.notCopied?.map(({ source }) => source)).toEqual(missed);
    expect(await namesOf(files)).toEqual(missed);
    // The store is held at that moment too.
    expect(await collectOn(files, { [ASK]: ok({ exitCode: 4, output: '' }) })).toEqual([UPDATE, ASK]);
    expect(await namesOf(files)).toEqual(missed);
    expect(await collectOn(files, { [ASK]: ok({ exitCode: 3, output: '' }) })).toEqual([UPDATE, ASK]);
    expect(await namesOf(files)).toEqual(['North']);
    expect(await collectOn(files)).toEqual([UPDATE]);
  });

  it('the same for a set-up in the background, for a program that did not start and for one that a crash stopped', async () => {
    const background = diskOf(whole);
    await setupOf(background).background({ sinceDays: 3 }, TEAMS);
    // A crash before the end: only the record says what was asked for.
    expect(await namesOf(background)).toEqual(missed);
    expect(await collectOn(background)).toEqual([UPDATE, ASK]);
    expect(await collectOn(background)).toEqual([UPDATE]);

    const held = diskOf(whole);
    await setupOf(held).background({ sinceDays: 3 }, TEAMS);
    await setupOf(held, { [teamsRun]: ok({ exitCode: 4, output: '' }) }).child({ sinceDays: 3 }, TEAMS, NOW);
    expect(await namesOf(held)).toEqual(missed);

    const absent = diskOf(whole);
    await setupOf(absent, { [teamsRun]: err({ kind: 'not-started', message: 'no such program' }) }).wait({ sinceDays: 3 }, TEAMS);
    expect(await collectOn(absent)).toEqual([UPDATE, ASK]);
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
    await setupOf(files, { [teamsRun]: ok({ exitCode: 1, output: 'HTTP 429' }) }).wait({ sinceDays: 3 }, TEAMS);
    expect(await namesOf(files)).toEqual(['every team']);
    expect(await collectOn(files)).toEqual([UPDATE]);

    const copied = diskOf({ ...whole, chosen: chosenText({}) });
    await setupOf(copied, { [teamsRun]: err({ kind: 'timed-out', message: 'stopped' }) }).wait({ sinceDays: 3 }, TEAMS);
    expect(await namesOf(copied)).toEqual([]);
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
    const wrong = { [askOf('--team Slaes --teams all')]: ok({ exitCode: 1, output: 'no team Slaes' }) };

    expect(await collectOn(files, wrong)).toEqual([UPDATE, askOf('--team Slaes --teams all')]);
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
