import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import type { Seed } from '../test-helpers/first-copy-world.ts';
import { HOME, INDEX, ASKED, UPDATE, AGAIN, NEXT, first, later, chosenText, diskOf, checked, setUp, collectOn, markOf, askOf } from '../test-helpers/first-copy-world.ts';

describe('the sources of the first copy that are not there yet', () => {
  it('store-setup names each one with its reason in plain words, from the list of the sync tool', async () => {
    const chosen = chosenText({
      sources: [
        { kind: 'mailbox', id: 'me', name: 'Mailbox', since: '2026-11-30', reason: 'failed at listFolders: HTTP 429' },
        { kind: 'people', id: 'me', name: 'People', since: '2026-11-30' },
        { kind: 'chats', id: 'chats', name: 'Chats', reason: 'failed at sync: not in the copy yet, and this run did not ask for it; the next update does' },
        {
          kind: 'team',
          id: 'team-1',
          name: 'Sales',
          parts: [
            { id: 'c-1', name: 'Deals', refused: ['2026-11-30'], reason: 'its posts could not be listed: Access denied (HTTP 403)' },
            { id: 'c-2', name: 'Old deals', refused: ['2026-11-28', '2026-11-29', '2026-11-30'], reason: 'its posts could not be listed: Access denied (HTTP 403)' },
          ],
        },
      ],
      asked: [
        { kind: 'todo', name: 'every To Do list', ask: { every: ['todo'] }, reason: 'failed at listTaskLists: HTTP 429' },
        { kind: 'plan', name: 'every plan', ask: { every: ['plan'] }, of: [{ id: 'g-1', name: 'North', reason: 'HTTP 503' }] },
      ],
    });

    const summary = await setUp(diskOf({ chosen }), 3, 'the first copy is not complete: Mailbox');

    expect(summary?.ok).toBe(true);
    expect(summary?.notCopied).toEqual([
      { source: 'Mailbox', reason: AGAIN },
      { source: 'Chats', reason: NEXT },
      { source: 'Sales (Deals)', reason: 'Microsoft refused the access. Ask its owner to give you access.' },
      { source: 'every To Do list', reason: AGAIN },
      { source: 'every plan (North)', reason: AGAIN },
    ]);
  });

  it('a team whose other channels are still to be listed is missing itself, beside each channel that is missing', async () => {
    const DAYS = ['2026-11-28', '2026-11-29', '2026-11-30'];
    const [busy, gone] = [{ reason: 'failed at listChannels: HTTP 429' }, { reason: 'failed at listChannels: HTTP 403', refused: DAYS }];
    const deals = { name: 'Deals', reason: 'its posts could not be listed: HTTP 503' };
    const teams = [
      { name: 'Sales', unlisted: true, ...busy, parts: [{ ...deals, refused: DAYS }] },
      { name: 'North', unlisted: true, ...busy, parts: [deals] },
      { name: 'South', unlisted: true, ...gone, parts: [deals] },
      { name: 'East', unlisted: true, ...gone, parts: [{ ...deals, refused: DAYS }] },
      // Its list is known: the reason is an old one.
      { name: 'West', ...busy, parts: [deals] },
    ];
    const files = diskOf({ chosen: chosenText({ sources: teams.map((team) => ({ kind: 'team', ...team })) }) });

    const found = await checked(files);

    expect(found?.notCopied).toEqual(['Sales', 'North', 'North (Deals)', 'South (Deals)', 'West (Deals)'].map((source) => ({ source, reason: AGAIN })));
  });

  it('a whole copy, a list that cannot be read and an entry with no name give nothing to name', async () => {
    const wanted = [
      chosenText({}),
      '{"version":1',
      '{"sources":"none"}',
      chosenText({ sources: [{ kind: 'mailbox' }, { name: 'Mailbox' }, null] }),
      '{"sources":[],"asked":7}',
      chosenText({ asked: [{ kind: 'plan', name: 'every plan', of: [] }] }),
    ];

    const found = await Promise.all(wanted.map(async (chosen) => setUp(diskOf({ chosen, folders: ['Mailbox', 'Calendar', 'To Do', 'Chats'] }), 0, 'done')));

    expect(found.map((one) => [one?.ok, one !== undefined && 'notCopied' in one])).toEqual(wanted.map(() => [true, false]));
  });

  it('a set-up that stopped names them too, and check goes on from there: no second set-up', async () => {
    const chosen = chosenText({ sources: [{ kind: 'mailbox', name: 'Mailbox', reason: 'failed at listFolders: HTTP 401' }] });
    const files = diskOf({ chosen, folders: ['Calendar', 'To Do', 'Chats'] });

    const summary = await setUp(files, 1, 'failed at listFolders: HTTP 401');

    expect([summary?.ok, summary?.notCopied]).toEqual([false, [{ source: 'Mailbox', reason: 'your sign-in to Microsoft ended. Sign in again.' }]]);
    expect(await checked(files)).toEqual({ ready: false, storeSetUp: true, notCopied: [{ source: 'Mailbox', reason: 'your sign-in to Microsoft ended. Sign in again.' }] });
    expect(await collectOn(files)).toEqual([UPDATE]);
  });

  it('check is ready when only the mail is there, and not while the mail is missing', async () => {
    const calendar = { kind: 'calendar', name: 'Calendar', reason: 'failed at listEvents: HTTP 429' };
    const mail = { kind: 'mailbox', name: 'Mailbox', reason: 'failed at listFolders: HTTP 403', refused: ['2026-11-28', '2026-11-29'] };

    const withMail = diskOf({ folders: ['Mailbox'], chosen: chosenText({ sources: [calendar] }) });
    expect(await checked(withMail)).toEqual({
      ready: true,
      storeSetUp: true,
      notCopied: [{ source: 'Calendar', reason: AGAIN }],
    });
    const waiting = diskOf({ folders: ['Calendar'], chosen: chosenText({ sources: [mail] }) });
    const noMail = await checked(waiting);
    expect([noMail?.ready, noMail?.notCopied?.length]).toEqual([false, 1]);
    // A mailbox that Microsoft refuses for good (no mail in this account) stops nothing.
    const none = { ...mail, refused: [...mail.refused, '2026-11-30'] };
    const refusedMail = diskOf({ folders: ['Calendar'], chosen: chosenText({ sources: [none] }) });
    expect(await checked(refusedMail)).toEqual({ ready: true, storeSetUp: true });
  });

  it('with no source and no list, the store is not set up', async () => {
    const files = diskOf({ chosen: chosenText({}) });

    expect(await checked(files)).toEqual({ ready: false, storeSetUp: false });
    expect(await collectOn(files)).toEqual([]);
  });
});

// Each source of a set-up: its flag, its folder, its kind and its words.
const EVERY = [
  ['--mailbox', 'Mailbox', 'mailbox', 'Mailbox'],
  ['--calendar', 'Calendar', 'calendar', 'Calendar'],
  ['--todo-lists all', 'To Do', 'todo', 'every To Do list'],
  ['--chats all', 'Chats', 'chats', 'Chats'],
  ['--teams all', 'Teams', 'team', 'every team'],
  ['--groups all', 'Group inboxes', 'group', 'every group inbox'],
  ['--onedrive', 'OneDrive', 'site', 'your OneDrive'],
  ['--sites all', 'SharePoint sites', 'site', 'every site'],
  ['--loop all', 'Loop workspaces', 'site', 'every Loop workspace'],
  ['--notebooks all', 'OneNote', 'notebook', 'every notebook'],
  ['--lists all', 'SharePoint lists', 'lists', 'the lists of every site'],
  ['--plans all', 'Planner', 'plan', 'every plan'],
] as const;
const REST = '--calendar --chats all';

describe('a store whose first copy an older sync tool did not finish', () => {
  it('a store that got nothing at all is not set up: the set-up runs again, and check names no source', async () => {
    expect(await checked(diskOf({ sync: first }))).toEqual({ ready: false, storeSetUp: false });
  });

  it('collect asks one time for what the first set-up did not get, after the update', async () => {
    const files = diskOf({ sync: first, folders: ['Mailbox', 'To Do'], texts: { [`${HOME}/todo-lists.json`]: '{}' } });

    expect(await checked(files)).toEqual({ ready: true, storeSetUp: true, notCopied: ['Calendar', 'Chats'].map((source) => ({ source, reason: NEXT })) });
    expect(await collectOn(files, { [askOf(REST)]: ok({ exitCode: 3, output: '' }) })).toEqual([UPDATE, askOf(REST)]);
    expect(await collectOn(files)).toEqual([UPDATE]);
    // From now on, only the list of the sync tool counts.
    expect(await checked(files)).toEqual({ ready: true, storeSetUp: true });
  });

  it('after a later set-up replaced the record, the four sources of the first one still count, with those of the later one', async () => {
    const files = diskOf({ sync: later, folders: ['To Do', 'Mailbox'], missing: [INDEX], texts: { [`${HOME}/todo-lists.json`]: '{}' } });

    const read = await checked(files);

    expect([read?.ready, read?.notCopied?.map(({ source }) => source)]).toEqual([false, ['Mailbox', 'Calendar', 'Chats', 'every notebook']]);
    expect(await collectOn(files)).toEqual([UPDATE, askOf('--mailbox --calendar --chats all --notebooks all')]);
  });

  it('it asks again when the sync tool did not take the question, and not when its list has them now', async () => {
    const seed: Seed = { sync: { ...first, sources: ['--mailbox', '--calendar'] }, folders: ['Mailbox'] };
    const failing = { [askOf('--calendar')]: ok({ exitCode: 1, output: 'failed at listEvents: HTTP 429' }) };
    const files = diskOf(seed);

    expect(await collectOn(files, failing)).toEqual([UPDATE, askOf('--calendar')]);
    const day = first.startedAt;
    expect(JSON.parse(files.written[ASKED] ?? '')).toEqual({ waiting: [['--calendar']], settled: day, since: { '--calendar': day } });
    expect(await collectOn(files, failing)).toEqual([UPDATE, askOf('--calendar')]);

    const kept = diskOf({ ...seed, chosen: chosenText({ sources: [{ kind: 'calendar', name: 'Calendar', reason: 'HTTP 429' }] }) });
    const before = await checked(kept);
    expect(before?.notCopied).toEqual([{ source: 'Calendar', reason: AGAIN }]);
    expect(await collectOn(kept, failing)).toEqual([UPDATE]);
    expect(kept.written[ASKED]).toBe(markOf());
    const read = await checked(kept);
    expect(read?.notCopied).toEqual([{ source: 'Calendar', reason: AGAIN }]);
  });

  it('each source that a set-up can name is compared with its folder', async () => {
    const seed: Seed = { sync: { ...first, sources: EVERY.flatMap(([flag]) => flag.split(' ')) }, folders: ['Mailbox'], missing: [INDEX] };
    const empty = diskOf(seed);

    const read = await checked(empty);

    expect(read?.notCopied).toEqual(EVERY.map((one) => ({ source: one[3], reason: NEXT })));
    expect(await collectOn(empty)).toEqual([UPDATE, askOf(EVERY.map(([flag]) => flag).join(' '))]);
    const whole = await checked(diskOf({ ...seed, folders: EVERY.map(([, folder]) => folder), texts: { [INDEX]: '' }, missing: [] }));
    expect(whole).toEqual({ ready: true, storeSetUp: true });
  });

  it.each(EVERY)('%s in the list of the sync tool is not asked for a second time, and each other source is', async (_flag, _folder, kind, source) => {
    // One team of the list says nothing about every team, and the OneDrive nothing about every site.
    const chosen = chosenText({ sources: [{ kind, name: 'One' }], asked: [{ kind, name: source }] });

    const read = await checked(diskOf({ sync: { ...first, sources: EVERY.flatMap(([flag]) => flag.split(' ')) }, folders: ['Mailbox'], missing: [INDEX], chosen }));

    expect(read?.notCopied?.map((one) => one.source)).toEqual(['One', source, ...EVERY.map((one) => one[3]).filter((name) => name !== source)]);
  });

  it('a whole store, a store that the skill did not make and one whose update failed get no question', async () => {
    const whole = diskOf({ sync: { ...first, sources: ['--mailbox', '--sites', 'all'] }, folders: ['Mailbox', 'SharePoint sites'] });
    expect(await collectOn(whole)).toEqual([UPDATE]);
    expect(whole.written[ASKED]).toBe(markOf());

    const byHand = diskOf({ folders: ['Mailbox'] });
    expect(await collectOn(byHand)).toEqual([UPDATE]);
    expect(byHand.written[ASKED]).toBeUndefined();

    const failed = diskOf({ sync: { ...first, sources: ['--calendar'] }, folders: ['Mailbox'] });
    expect(await collectOn(failed, { [UPDATE]: ok({ exitCode: 1, output: 'not signed in' }) })).toEqual([UPDATE]);
  });

  it('the people of the company are no part of a first copy: nobody waits for them or asks for them', async () => {
    const files = diskOf({ sync: { ...first, sources: ['--mailbox', '--people'] }, folders: ['Mailbox'], chosen: chosenText({ sources: [{ kind: 'people', name: 'People' }] }) });

    expect(await checked(files)).toEqual({ ready: true, storeSetUp: true });
    expect(await collectOn(files)).toEqual([UPDATE]);
  });
});
