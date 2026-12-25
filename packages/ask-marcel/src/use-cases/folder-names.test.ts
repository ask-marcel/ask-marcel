import { describe, expect, it } from 'bun:test';
import type { LateWorld, Ran, Written } from '../test-helpers/late-world.ts';
import { chosenOf, createLateWorld, STORE } from '../test-helpers/late-world.ts';

// Two sources with one name have a folder each: the second one is `To Do/Tasks-4f1c09ab`. The owner knows its name only, and the
// record of the sync tool in the folder says it.
const [TWIN, OLD] = ['Tasks-4f1c09ab', '2026-10-01T00:00:00Z'];
const RUN = `${STORE}/_runs/2026-12-02T07-00-00.000Z/changes.jsonl`;

const recordOf = (kind: string, name: unknown): string => JSON.stringify({ version: 1, source: { kind, id: 'l2', name }, tasks: {} });
const record = (folder: string, text: string): Written => ({ path: `${folder}/.sync-state.json`, text, row: null });
const taskOf = (folder: string, id: string): Written => ({
  path: `To Do/${folder}/undated/${id}.md`,
  text: ['---', 'status: notStarted', `last_modified: "${OLD}"`, `task_id: ${id}`, '---', '', '# Task', ''].join('\n'),
  row: null,
});

// A store with one source and one closed run, and then a run whose update brought the notes.
const runWith = async (notes: ReadonlyArray<Written>, ids: ReadonlyArray<string>): Promise<Ran> => {
  const world = createLateWorld();
  await world.sync('2026-12-01T07:00:00.000Z', { chosen: chosenOf([]), mails: [], notes: [{ path: 'Calendar/2026-12-01/a.md', row: {} }] });
  await world.run('2026-12-01');
  const rows = ids.map((key) => `${JSON.stringify({ source_kind: 'todo', key, kind: 'added' })}\n`).join('');
  const runs = { path: RUN.slice(STORE.length + 1), text: rows, row: null };
  return world.run('2026-12-02', { notes: [...notes, runs] });
};
const linesOf = ({ digest }: Ran): ReadonlyArray<string> => digest.split('\n').filter((line) => line.startsWith('Tell the owner: new To Do list'));
const lineOf = (name: string): string => `Tell the owner: new To Do list "${name}", with 1 open task. Its older tasks are no news one by one.`;

describe('a new To Do list whose name another list has', () => {
  it('is named by its record and not by its folder', async () => {
    const found = await runWith([taskOf(TWIN, 'id-1'), record(`To Do/${TWIN}`, recordOf('todo', 'Tasks'))], ['id-1']);

    expect([found.paths, linesOf(found)]).toEqual([[], [lineOf('Tasks')]]);
  });

  it('has a line of its own when both lists are new', async () => {
    const notes = [taskOf('Tasks', 'id-1'), taskOf(TWIN, 'id-2')];
    const found = await runWith([...notes, record('To Do/Tasks', recordOf('todo', 'Tasks')), record(`To Do/${TWIN}`, recordOf('todo', 'Tasks'))], ['id-1', 'id-2']);

    expect([found.paths, linesOf(found)]).toEqual([[], [lineOf('Tasks'), lineOf('Tasks')]]);
  });

  it('is named in one line, also when its name has a line break', async () => {
    const found = await runWith([taskOf(TWIN, 'id-1'), record(`To Do/${TWIN}`, recordOf('todo', ' Tasks\n of  Sam '))], ['id-1']);

    expect(linesOf(found)).toEqual([lineOf('Tasks of Sam')]);
  });

  it.each([
    ['is missing', undefined],
    ['is empty', ''],
    ['is cut', '{ "version": 1, "source": { "kind": "todo", "id": "l2", "na'],
    ['is no object', 'null'],
    ['has no source', '{}'],
    ['has a name that is no text', recordOf('todo', 7)],
    ['has an empty name', recordOf('todo', ' ')],
  ])('is named by its folder when the record %s', async (_, text) => {
    const found = await runWith([taskOf(TWIN, 'id-1'), ...(text === undefined ? [] : [record(`To Do/${TWIN}`, text)])], ['id-1']);

    expect([found.paths, linesOf(found)]).toEqual([[], [lineOf(TWIN)]]);
  });
});

// The line of the older items when a team and a group come late.
const olderLineWith = async (notes: ReadonlyArray<Written>): Promise<string | undefined> => {
  const world: LateWorld = createLateWorld();
  const missing = ['team', 'group'].map((kind) => ({ kind, name: 'Sales', since: '2026-12-01', reason: 'failed at list: HTTP 429' }));
  await world.sync('2026-12-01T07:00:00.000Z', { chosen: chosenOf(missing), mails: [], notes: [{ path: 'Calendar/2026-12-01/a.md', row: { when: OLD } }] });
  await world.run('2026-12-01');
  const { digest } = await world.run('2026-12-02', { chosen: chosenOf([]), notes });
  return digest.split('\n').find((line) => line.startsWith('- Older items'));
};
const oldNote = (path: string): Written => ({ path, row: { when: OLD } });
const END = 'They are in the store, and no news one by one.';

describe('the count of the older items of a late source whose name another source has', () => {
  it('names it by its record, and adds the items of two sources with one name', async () => {
    const [first, second, group] = ['Teams/Sales', 'Teams/Sales-4f1c09ab', 'Group inboxes/Sales-0c2d11ee'];
    const notes = [oldNote(`${first}/General/2026-10-01/a.md`), oldNote(`${second}/General/2026-10-01/b.md`), oldNote(`${group}/threads/c/c.md`)];
    const records = [record(first, recordOf('team', 'Sales')), record(second, recordOf('team', 'Sales')), record(group, recordOf('group', 'Sales'))];

    expect(await olderLineWith([...notes, ...records])).toBe(`- Older items that came with the first copy: Teams/Sales: 2, Group inboxes/Sales: 1. ${END}`);
  });

  it('names it by its folder when there is no record', async () => {
    expect(await olderLineWith([oldNote('Teams/Sales-4f1c09ab/General/2026-10-01/b.md')])).toBe(`- Older items that came with the first copy: Teams/Sales-4f1c09ab: 1. ${END}`);
  });
});
