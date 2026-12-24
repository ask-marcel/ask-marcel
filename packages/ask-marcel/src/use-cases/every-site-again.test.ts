import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import type { Seed } from '../test-helpers/first-copy-world.ts';
import { ASKED, askOf, checked, chosenText, collectOn, diskOf, first, later, markOf, setupOf, UPDATE } from '../test-helpers/first-copy-world.ts';
import type { Written } from '../test-helpers/late-world.ts';
import { createLateWorld, HOME } from '../test-helpers/late-world.ts';

const note = (path: string, when: string): Written => ({ path: `SharePoint sites/${path}`, row: { when } });

// The sync tool before 0.4.0 took a list of the sites that Microsoft gave in part as whole, and told nobody.
describe('every site, in a store that an older sync tool made', () => {
  const older: Seed = { sync: { ...first, sources: ['--mailbox', '--sites', 'all'] }, folders: ['Mailbox', 'SharePoint sites'] };
  const ASK = askOf('--sites all');

  it('is asked for one time more, and check does not call it missing', async () => {
    const files = diskOf(older);

    expect(await checked(files)).toEqual({ ready: true, storeSetUp: true });
    expect(await collectOn(files)).toEqual([UPDATE, ASK]);
    expect(files.written[ASKED]).toBe(markOf());
    expect(await collectOn(files)).toEqual([UPDATE]);
    expect(await checked(files)).toEqual({ ready: true, storeSetUp: true });
  });

  it('a question that Microsoft refused is not asked again, and one that the store did not take is', async () => {
    const [busy, held] = [diskOf(older), diskOf(older)];

    expect(await collectOn(busy, { [ASK]: ok({ exitCode: 1, output: 'HTTP 429' }) })).toEqual([UPDATE, ASK]);
    expect(await collectOn(busy)).toEqual([UPDATE]);
    expect(await collectOn(held, { [ASK]: ok({ exitCode: 4, output: 'the store is held' }) })).toEqual([UPDATE, ASK]);
    expect(await collectOn(held)).toEqual([UPDATE, ASK]);
  });

  it('with no site in the store it is missing, and is asked for in the same question, not twice', async () => {
    const files = diskOf({ ...older, folders: ['Mailbox'] });

    const read = await checked(files);

    expect(read?.notCopied?.map(({ source }) => source)).toEqual(['every site']);
    expect(await collectOn(files)).toEqual([UPDATE, ASK]);
  });

  it('a set-up before the next collect does not lose the question', async () => {
    const files = diskOf(older);

    await setupOf(files).wait({ sinceDays: 3 }, ['--notebooks', 'all']);

    expect(await collectOn(files)).toEqual([UPDATE, ASK]);
  });

  it.each<[string, Seed]>([
    ['whose set-up asked for no site', { ...older, sync: { ...first, sources: ['--mailbox'] } }],
    ['whose set-up asked for one site', { ...older, sync: { ...first, sources: ['--mailbox', '--site-url', 'https://tenant.example/sites/Offers'] } }],
    ['whose set-up asked for every team', { sync: { ...first, sources: ['--mailbox', '--teams', 'all'] }, folders: ['Mailbox', 'Teams', 'SharePoint sites'] }],
    ['whose last set-up asked for other sources', { sync: later, folders: ['Mailbox', 'Calendar', 'To Do', 'Chats', 'OneNote', 'SharePoint sites'] }],
    ['that this version made', { ...older, texts: { [ASKED]: markOf() } }],
    ['whose list has the question now', { ...older, chosen: chosenText({ asked: [{ kind: 'site', name: 'every site' }] }) }],
    ['that the skill did not make', { folders: ['Mailbox', 'SharePoint sites'] }],
  ])('a store %s gets no question', async (_which, seed) => {
    expect(await collectOn(diskOf(seed))).toEqual([UPDATE]);
  });

  it('the older files of a site that comes with it are counted, and are no news one by one', async () => {
    const world = createLateWorld();
    await world.sync('2026-12-01T07:00:00.000Z', { mails: [], notes: [note('Offers/Documents/a.md', '2026-10-01T00:00:00Z')] });
    await world.run('2026-12-01');
    await world.files.writeText(`${HOME}/store-sync.json`, JSON.stringify({ ...first, startedAt: '2026-12-01T07:00:00.000Z', sources: ['--mailbox', '--sites', 'all'] }));

    const came = [note('Venues/Documents/old.md', '2026-10-01T00:00:00Z'), note('Venues/Documents/new.md', '2026-12-02T10:00:00Z')];
    const { paths, digest } = await world.run('2026-12-04', { notes: came });

    expect(paths).toEqual(['SharePoint sites/Venues/Documents/new.md']);
    expect(digest).toContain('Older items that came with the first copy: SharePoint sites/Venues: 1.');
  });
});
