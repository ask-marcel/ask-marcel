import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';
import type { StoreFile } from './ports/store.ts';

// The first collect with `--todo-lists all` copies each To Do list that was made after the set-up, with all its tasks.
const HOME = 'work/.marcel';
const STORE = `${HOME}/store`;
const RUNS = `${STORE}/_runs`;
const COLLECT = 'work/collect.json';
const SNAPSHOT = 'state/messages-2026-12-22T08-00-00Z.jsonl';
const AFTER = '2026-12-23T07:56:00.000Z';
const RUN = '2026-12-23T07-55-01.000Z/changes.jsonl';
const [OLD_TIME, NEW_TIME] = ['2026-12-01T09:00:00Z', '2026-12-22T09:00:00Z'];

type Task = {
  readonly file: string;
  readonly list?: string;
  readonly id?: string;
  readonly status?: string;
  readonly at?: string;
  readonly row?: string;
  readonly source?: string;
  readonly written?: boolean;
};

const noteOf = ({ id, status = 'notStarted', at = OLD_TIME }: Task): string =>
  ['---', `status: ${status}`, `last_modified: "${at}"`, ...(id === undefined ? [] : [`task_id: ${id}`]), '---', '', '# Task', 'status: completed', ''].join('\n');

type Outcome = { readonly nothingNew: boolean; readonly baseline: number; readonly news: ReadonlyArray<unknown>; readonly digest: string };

const run = async (
  list: string,
  tasks: ReadonlyArray<Task>,
  {
    unread,
    missingFolders,
    ownFiles = [],
  }: { readonly unread?: ReadonlyArray<string>; readonly missingFolders?: ReadonlyArray<string>; readonly ownFiles?: ReadonlyArray<string> } = {}
): Promise<Outcome> => {
  const folderOf = (task: Task): string => `To Do/${task.list ?? list}`;
  const rows = tasks.map((task) => `${JSON.stringify({ source_kind: task.source ?? 'todo', key: task.id, kind: task.row ?? 'added', what: ['content'] })}\n`).join('');
  const files = createFilesFake({
    texts: {
      [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-12-23T07:55:00.000Z', sources: [], agentPlugins: [] }),
      [`${HOME}/state.json`]: JSON.stringify({ cursor: '2026-12-22T08:00:00.000Z', snapshot: SNAPSHOT }),
      [`${RUNS}/${RUN}`]: rows,
      ...Object.fromEntries(tasks.map((task) => [`${STORE}/${folderOf(task)}/${task.file}`, noteOf(task)])),
    },
    ...(unread !== undefined && { failReadAt: unread }),
  });
  const inFolder = (folder: string): ReadonlyArray<StoreFile> =>
    [...tasks.filter((task) => folderOf(task) === folder).map((task) => task.file), '_index.md', '.sync-state.json', ...ownFiles].map((path) => ({ path, modifiedAt: AFTER }));
  const store = createStoreFake({
    indexes: { [`${HOME}/${SNAPSHOT}`]: [], [`${STORE}/Mailbox/_meta/messages.jsonl`]: [] },
    files: tasks.filter((task) => task.written !== false).map((task) => ({ path: `${folderOf(task)}/${task.file}`, modifiedAt: AFTER })),
    ...(missingFolders !== undefined && { missingFolders }),
    outputs: { [RUNS]: [{ path: RUN, modifiedAt: AFTER }], ...Object.fromEntries(tasks.map((task) => [`${STORE}/${folderOf(task)}`, inFolder(folderOf(task))])) },
  });
  const deps = { files, store, clock: createClockFake('2026-12-23T08:00:00.000Z', 0), logger: createLoggerFake(), home: HOME, storeFolder: STORE, workspace: 'work' };
  const result = await createChanges({ ...deps, plugins: [], accounted: [], marker: `${HOME}/store-sync.json` })(COLLECT);
  if (!result.ok) throw new Error(result.error.message);
  const { nothingNew, extensionBaseline, changesFile, digestFile } = result.value;
  const rowsOut = (files.written[changesFile] ?? '').split('\n').filter((line) => line !== '');
  const news = rowsOut.map((line) => (JSON.parse(line) as { readonly path: string }).path);
  return { nothingNew, baseline: extensionBaseline, news, digest: files.written[digestFile] ?? '' };
};

const SEEDS: Task = { file: 'undated/Buy seeds.md', id: 'id-1' };
const FENCE: Task = { file: '2026-12-24/Paint the fence.md', id: 'id-2', status: 'inProgress' };
const DONE: Task = { file: 'undated/Call Robin.md', id: 'id-3', status: 'completed' };

describe('a To Do list that the store has for the first time', () => {
  it('gives one line with its open tasks, and its older tasks are no news one by one', async () => {
    const found = await run('Garden', [SEEDS, FENCE, DONE]);

    expect([found.news, found.baseline]).toEqual([[], 3]);
    expect(found.digest).toContain('\nTell the owner: new To Do list "Garden", with 2 open tasks. Its older tasks are no news one by one.\n');
  });

  it('gives its own line when there is more than one', async () => {
    const { digest } = await run('Garden', [SEEDS, { ...DONE, list: 'Cars' }]);

    expect(digest.match(/^Tell the owner: new To Do list .* open tasks?/gm)).toEqual([
      'Tell the owner: new To Do list "Cars", with 0 open tasks',
      'Tell the owner: new To Do list "Garden", with 1 open task',
    ]);
  });

  it('counts an open task that is no change of this run', async () => {
    const found = await run('Garden', [SEEDS, { ...FENCE, written: false }]);

    expect([found.news, found.baseline]).toEqual([[], 1]);
    expect(found.digest).toContain('with 2 open tasks.');
  });

  it('counts as new when the sync tool put its report into the folder: a list that was gone and came back', async () => {
    const found = await run('Garden', [SEEDS], { ownFiles: ['_sync-report.md'] });

    expect(found.news).toEqual([]);
    expect(found.digest).toContain('Tell the owner: new To Do list "Garden", with 1 open task.');
  });

  it('is enough for a run to go on: the owner hears of the list', async () => {
    const found = await run('Garden', [SEEDS]);

    expect(found.nothingNew).toBe(false);
    expect(found.digest).toContain('with 1 open task.');
    expect(found.digest).not.toContain('Nothing new.');
  });

  it('gives a task that changed since the last run as news', async () => {
    const found = await run('Garden', [SEEDS, { ...FENCE, at: NEW_TIME }]);

    expect([found.news, found.baseline]).toEqual([[`To Do/Garden/${FENCE.file}`], 1]);
    expect(found.digest).toContain('Tell the owner: new To Do list "Garden", with 2 open tasks.');
  });

  it('gives no line when each of its tasks is news: the list was made since the last run', async () => {
    const found = await run('Garden', [{ ...SEEDS, at: NEW_TIME }]);

    expect([found.news, found.baseline]).toEqual([[`To Do/Garden/${SEEDS.file}`], 0]);
    expect(found.digest).not.toContain('Tell the owner: new To Do list');
  });
});

describe('a To Do list that the program cannot take for a new one', () => {
  const path = `To Do/Tasks/${SEEDS.file}`;

  it.each([
    ['it holds a task that was there before', [SEEDS, { ...FENCE, row: 'updated', written: false }], {}],
    ['a note has no id', [SEEDS, { file: FENCE.file, written: false }], {}],
    ['a note cannot be read', [SEEDS, { ...FENCE, written: false }], { unread: [`${STORE}/To Do/Tasks/${FENCE.file}`] }],
    ['the change file cannot be read', [SEEDS], { unread: [`${RUNS}/${RUN}`] }],
    ['the row of a note is of another source', [SEEDS, { ...FENCE, source: 'planner', written: false }], {}],
    ['its folder cannot be listed', [SEEDS], { missingFolders: [`${STORE}/To Do/Tasks`] }],
  ])('stays news when %s', async (_, tasks, seed) => {
    const found = await run('Tasks', tasks, seed);

    expect(found.news).toEqual([path]);
    expect(found.digest).not.toContain('Tell the owner: new To Do list');
  });
});
