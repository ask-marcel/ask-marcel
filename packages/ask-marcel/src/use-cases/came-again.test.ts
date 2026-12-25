import { describe, expect, it } from 'bun:test';
import type { LateWorld, Ran, Written } from '../test-helpers/late-world.ts';
import { chosenOf, createLateWorld, HOME } from '../test-helpers/late-world.ts';

// Version 0.3.0 of the sync tool mixed two teams with one name in the folder `Teams/Sales`, and 0.4.0 reads the second one again
// into `Teams/Sales-4f1c09ab`. The old notes stay in the first folder.
const [FIRST, SECOND, OLD, LAST] = ['Teams/Sales', 'Teams/Sales-4f1c09ab', '2026-10-01T09:00:00Z', '2026-11-20T09:00:00Z'];
const DAY = '2026-12-02';

const recordOf = (folder: string, id: string, name = 'Sales'): Written => ({
  path: `${folder}/.sync-state.json`,
  text: JSON.stringify({ version: 1, source: { kind: 'team', id, name }, channels: {} }),
  row: null,
});

type Row = { readonly key?: string | null; readonly kind?: string; readonly when?: string | null };
type Post = { readonly id: string; readonly at?: string; readonly team?: string; readonly row?: Row | null };
const textOf = ({ id, at = OLD, team = 't2' }: Post): string =>
  ['---', 'team: Sales', `created: "${OLD}"`, `last_modified: "${at}"`, `team_id: ${team}`, 'channel_id: c2', `post_id: "${id}"`, '---', '', 'Hello.'].join('\n');
const pathOf = (folder: string, id: string): string => `${folder}/Deals/2026-10-01/${id}.md`;
const kept = (post: Post): Written => ({ path: pathOf(FIRST, post.id), text: textOf(post), row: {} });

// An update that wrote these posts into the folder of the second team, with the rows of its change file.
const update = (posts: ReadonlyArray<Post>): ReadonlyArray<Written> => {
  const run = `${DAY}T07:00:00.000Z`;
  const rows = posts.flatMap(({ id, at = OLD, row }) => (row === null ? [] : `${JSON.stringify({ run, path: pathOf(SECOND, id), key: id, kind: 'added', when: at, ...row })}\n`));
  const notes = posts.map((post) => ({ path: pathOf(SECOND, post.id), text: textOf(post), row: null }));
  return [...notes, { path: `_runs/${DAY}T07-00-00.000Z/changes.jsonl`, text: rows.join(''), row: null }];
};

const RECORDS = [recordOf(FIRST, 't1'), recordOf(SECOND, 't2')];
const OTHER: Post = { id: 'other', row: { key: 'other', when: '2026-12-01T20:00:00Z' }, at: '2026-12-01T20:00:00Z' };
const mixed = async (posts: ReadonlyArray<Post>, more: ReadonlyArray<Written> = []): Promise<LateWorld> => {
  const world = createLateWorld();
  const notes = [recordOf(FIRST, 't1'), kept({ id: 'own', team: 't1' }), ...posts.map((post) => kept(post)), ...more];
  await world.sync('2026-12-01T07:00:00.000Z', { chosen: chosenOf([]), mails: [], notes });
  await world.run('2026-12-01');
  return world;
};
const linesOf = ({ digest }: Ran): ReadonlyArray<string> => digest.split('\n').filter((line) => line.startsWith('Tell the owner:'));
const lineOf = (count: string): string =>
  `Tell the owner: Teams/Sales has the same name as another source, and has a folder of its own now. ${count} came a second time for that. They are no news one by one.`;

describe('a team that the update took out of the folder of another one', () => {
  it('its old posts are counted in one line, and a post after the last plan is news', async () => {
    const world = await mixed([{ id: 'p1' }, { id: 'p2', at: LAST }]);
    const ran = await world.run(DAY, { notes: [...RECORDS, ...update([{ id: 'p1' }, { id: 'p2', at: LAST }, OTHER])] });

    expect([ran.paths, linesOf(ran), ran.summary.extensionBaseline]).toEqual([[pathOf(SECOND, 'other')], [lineOf('2 older items')], 2]);
  });

  it('a run with old posts only still tells the owner, one time', async () => {
    const world = await mixed([{ id: 'p1' }]);
    const ran = await world.run(DAY, { notes: [...RECORDS, ...update([{ id: 'p1' }])] });
    const next = await world.run('2026-12-03');

    expect([ran.paths, linesOf(ran), ran.summary.nothingNew, ran.digest.includes('Nothing new.')]).toEqual([[], [lineOf('1 older item')], false, false]);
    expect([linesOf(next), next.summary.nothingNew]).toEqual([[], true]);
  });

  it('a file that came with an old post is counted with it', async () => {
    const world = await mixed([{ id: 'p1' }]);
    const file = { path: `${SECOND}/Deals/2026-10-01/p1.attachments/Plan.docx.md`, text: 'The plan.', row: null };
    const ran = await world.run(DAY, { notes: [...RECORDS, ...update([{ id: 'p1' }]), file] });

    expect([ran.paths, linesOf(ran)]).toEqual([[], [lineOf('2 older items')]]);
  });

  it.each<[string, Post, Post]>([
    ['its row has no time', { id: 'p1', row: { when: null } }, { id: 'p1' }],
    ['it has no row', { id: 'p1', row: null }, { id: 'p1' }],
    ['its row has no id', { id: 'p1', row: { key: null } }, { id: 'p1' }],
    ['its row says that it changed', { id: 'p1', row: { kind: 'updated' } }, { id: 'p1' }],
    ['its note gives a later time than its row', { id: 'p1', at: '2026-12-01T20:00:00Z', row: { when: OLD } }, { id: 'p1', at: '2026-12-01T21:00:00Z' }],
    // The collect of the last closed run started at 08:00:01, and ended one minute later.
    ['it changed while the last collect ran', { id: 'p1', at: '2026-12-01T08:00:30Z' }, { id: 'p1', at: '2026-12-01T08:00:30Z' }],
    ['the first folder has an older answer of it', { id: 'p1', at: LAST }, { id: 'p1' }],
    ['the first folder does not have it', { id: 'p1' }, { id: 'p2' }],
  ])('a post is news when %s', async (_, post, before) => {
    const world = await mixed([before]);
    const ran = await world.run(DAY, { notes: [...RECORDS, ...update([post])] });

    expect([ran.paths, linesOf(ran)]).toEqual([[pathOf(SECOND, 'p1')], []]);
  });

  it('a post is news when the kept note gives no time', async () => {
    const bare = { ...kept({ id: 'p1' }), text: ['---', 'team_id: t2', 'post_id: p1', '---', ''].join('\n') };
    const world = await mixed([], [bare]);
    const ran = await world.run(DAY, { notes: [...RECORDS, ...update([{ id: 'p1' }])] });

    expect(ran.paths).toEqual([pathOf(SECOND, 'p1')]);
  });

  it('a post is news when a second row of the update says that it changed', async () => {
    const world = await mixed([{ id: 'p1' }]);
    const second = { run: `${DAY}T07:30:00.000Z`, path: pathOf(SECOND, 'p1'), key: 'p1', kind: 'updated', when: OLD };
    const changes = { path: `_runs/${DAY}T07-30-00.000Z/changes.jsonl`, text: `${JSON.stringify(second)}\n`, row: null };
    const ran = await world.run(DAY, { notes: [...RECORDS, ...update([{ id: 'p1' }]), changes] });

    expect([ran.paths, linesOf(ran)]).toEqual([[pathOf(SECOND, 'p1')], []]);
  });

  it('is found also when the two names differ in capitals', async () => {
    const world = await mixed([{ id: 'p1' }]);
    const ran = await world.run(DAY, { notes: [recordOf(FIRST, 't1', 'SALES'), recordOf(SECOND, 't2'), ...update([{ id: 'p1' }])] });

    expect([ran.paths, linesOf(ran)]).toEqual([[], [lineOf('1 older item')]]);
  });
});

describe('a new team that nothing proves to be of an older folder', () => {
  it.each<[string, ReadonlyArray<Written>, Post]>([
    ['the note is of the other team', RECORDS, { id: 'p1', team: 't1' }],
    ['its record is missing', [recordOf(FIRST, 't1')], { id: 'p1' }],
    ['the record of the other one is damaged', [{ path: `${FIRST}/.sync-state.json`, text: '{"cut', row: null }, recordOf(SECOND, 't2')], { id: 'p1' }],
    ['the other one has another name', [recordOf(FIRST, 't1', 'Offers'), recordOf(SECOND, 't2')], { id: 'p1' }],
  ])('its old posts are news when %s', async (_, records, before) => {
    const world = await mixed([before]);
    const ran = await world.run(DAY, { notes: [...records, ...update([{ id: 'p1' }])] });

    expect([ran.paths, linesOf(ran)]).toEqual([[pathOf(SECOND, 'p1')], []]);
  });

  it('its old posts are news when the folders cannot be listed', async () => {
    const world = await mixed([{ id: 'p1' }]);
    world.lock('Teams');
    const ran = await world.run(DAY, { notes: [...RECORDS, ...update([{ id: 'p1' }])] });

    expect(ran.paths).toEqual([pathOf(SECOND, 'p1')]);
  });
});

describe('a set-up in which the second team gets its folder', () => {
  const sync = {
    pid: 7,
    startedAt: `${DAY}T06:00:00.000Z`,
    window: { since: '2026-09-01' },
    sources: [],
    background: false,
    earlier: { firstDay: '2026-11-01', sources: [FIRST] },
    end: { endedAt: `${DAY}T07:00:00.000Z`, ok: true, exitCode: 0, lastLine: '' },
  };
  const runAfter = async (before: ReadonlyArray<Post>): Promise<Ran> => {
    const world = await mixed(before);
    await world.files.writeText(`${HOME}/store-sync.json`, JSON.stringify(sync));
    return world.run(DAY, { notes: [...RECORDS, ...update([{ id: 'p1' }, OTHER])] });
  };

  it('hides no new post of it when the copy had the team before', async () => {
    const ran = await runAfter([{ id: 'p1' }]);

    expect([ran.paths, linesOf(ran)]).toEqual([[pathOf(SECOND, 'other')], [lineOf('1 older item')]]);
  });

  it('is a silent baseline, as today, when the owner chose the team newly', async () => {
    const ran = await runAfter([]);

    expect([ran.paths, linesOf(ran), ran.summary.extensionBaseline]).toEqual([[], [], 2]);
  });
});
