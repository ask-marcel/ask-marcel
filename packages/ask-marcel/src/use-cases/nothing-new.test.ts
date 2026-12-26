import { describe, expect, it } from 'bun:test';
import { renderItemBook } from '../domain/items.ts';
import type { LateWorld, Ran, Written } from '../test-helpers/late-world.ts';
import { chosenOf, createLateWorld, HOME } from '../test-helpers/late-world.ts';

// With `nothingNew` the skill makes no plan. So one piece of news and one line of another kind never make "nothing" together.
const [DAY, OLD, NEW] = ['2026-12-02', '2026-10-01T09:00:00Z', '2026-12-01T20:00:00Z'];
const RUN = `${DAY}T07:00:00.000Z`;

const rowOf = (row: object): string => `${JSON.stringify({ run: RUN, kind: 'added', when: OLD, ...row })}\n`;
const rowsOf = (...rows: ReadonlyArray<object>): Written => ({ path: `_runs/${DAY}T07-00-00.000Z/changes.jsonl`, text: rows.map((row) => rowOf(row)).join(''), row: null });
const noteOf = (path: string, ...lines: ReadonlyArray<string>): Written => ({ path, text: ['---', ...lines, '---', '', 'The text.', ''].join('\n'), row: null });

const worldOf = async (chosen: string, notes: ReadonlyArray<Written> = []): Promise<LateWorld> => {
  const world = createLateWorld();
  await world.sync('2026-12-01T07:00:00.000Z', { chosen, mails: [], notes });
  await world.run('2026-12-01');
  return world;
};
const ALL_HERE = chosenOf([]);
const REVIEW = 'Calendar/2026-12-09/review.md';
const review = noteOf(REVIEW, `last_modified: "${NEW}"`);
const reviewRow = { path: REVIEW, key: 'review', when: NEW };
const recordOf = (folder: string, id: string): Written => ({
  path: `${folder}/.sync-state.json`,
  text: JSON.stringify({ source: { kind: 'team', id, name: 'Sales' } }),
  row: null,
});
const post = (folder: string): Written => noteOf(`${folder}/p1.md`, `last_modified: "${OLD}"`, 'team_id: t2', 'channel_id: c2', 'post_id: p1');
const told = ({ summary, digest }: Ran, line: string): ReadonlyArray<unknown> => [summary.news, summary.nothingNew, digest.includes(line)];

describe('one piece of news is news, also with', () => {
  it('one older item of a source that came late', async () => {
    const world = await worldOf(chosenOf([{ kind: 'calendar', name: 'Calendar', since: '2026-12-01', reason: 'failed at list: HTTP 429' }]), [noteOf('Chats/Sam/2026-11-01.md')]);
    const old = 'Calendar/2026-12-09/old.md';
    const ran = await world.run(DAY, { chosen: ALL_HERE, notes: [review, noteOf(old), rowsOf(reviewRow, { path: old, key: 'old' })] });

    expect(told(ran, 'Calendar: 1.')).toEqual([1, false, true]);
  });

  it('one item that came a second time, in the new folder of its team', async () => {
    const [first, second] = ['Teams/Sales', 'Teams/Sales-4f1c09ab'];
    const world = await worldOf(ALL_HERE, [recordOf(first, 't1'), post(first)]);
    const ran = await world.run(DAY, { notes: [recordOf(second, 't2'), post(second), review, rowsOf(reviewRow, { path: `${second}/p1.md`, key: 'p1' })] });

    expect(told(ran, '1 older item came a second time')).toEqual([1, false, true]);
  });

  it('one new To Do list', async () => {
    const task = 'To Do/Garden/undated/seeds.md';
    const world = await worldOf(ALL_HERE, [noteOf('Chats/Sam/2026-11-01.md')]);
    const seeds = noteOf(task, 'status: notStarted', `last_modified: "${OLD}"`, 'task_id: id-1');
    const ran = await world.run(DAY, { notes: [review, seeds, rowsOf(reviewRow, { path: task, key: 'id-1', source_kind: 'todo' })] });

    expect(told(ran, 'new To Do list "Garden"')).toEqual([1, false, true]);
  });

  it('one corrected day of a task', async () => {
    const world = await worldOf(ALL_HERE, [noteOf('Chats/Sam/2026-11-01.md')]);
    const [since, title] = ['2026-11-30T08:00:00.000Z', 'Call Robin'];
    const item = {
      id: 1,
      kind: 'task',
      state: 'open',
      title,
      due: '2026-12-23',
      who: null,
      keys: { task: 't1' },
      links: {},
      since,
      updated: since,
      closed: null,
      why: null,
    } as const;
    await world.files.writeText(`${HOME}/items.json`, renderItemBook({ nextId: 2, items: [item] }));
    const moved = { source_kind: 'todo', key: 't1', kind: 'moved', what: [], path: 'To Do/Tasks/2026-12-24/Call Robin.md', previous_path: 'To Do/Tasks/2026-12-23/Call Robin.md' };
    const ran = await world.run(DAY, { notes: [review, rowsOf(reviewRow, moved)] });

    expect(told(ran, '- #1: 2026-12-23 is now 2026-12-24')).toEqual([1, false, true]);
  });

  it('one new chat that refuses the owner', async () => {
    const world = await worldOf(ALL_HERE, [noteOf('Chats/Sam/2026-11-01.md')]);
    const chat = { source_kind: 'chats', source: 'Chats', list: 'no-access', place: 'Project chat', day: null, item: 'Project chat', kind: 'accessDenied', message: 'no access' };
    const refused = { version: 1, run: RUN, ...chat, message_id: null, url: null };
    const problems = { path: `_runs/${DAY}T07-00-00.000Z/problems.jsonl`, text: `${JSON.stringify(refused)}\n`, row: null };
    const ran = await world.run(DAY, { notes: [review, rowsOf(reviewRow), problems] });

    expect(told(ran, '- Chats: Project chat')).toEqual([1, false, true]);
  });
});
