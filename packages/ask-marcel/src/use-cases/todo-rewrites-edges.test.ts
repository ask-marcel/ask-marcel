import { describe, expect, it } from 'bun:test';
import type { Change } from '../domain/changes.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { newTaskLists } from './new-task-lists.ts';
import type { RewriteDeps } from './group-rewrites.ts';
import { rewrittenTasks } from './todo-rewrites.ts';

const STORE = 'work/.marcel/store';
const RUNS = `${STORE}/_runs`;
const RUN = '2026-12-23T07-55-01.000Z/changes.jsonl';
const AT_CURSOR = '2026-12-22T08:00:00Z';
const CURSOR = Date.parse(AT_CURSOR);
const AFTER = '2026-12-23T07:56:00.000Z';
const NOTE = 'To Do/Garden/undated/Buy seeds.md';

const changed = (path: string): Change => ({ source: 'file', group: 'news', kind: 'changed', path, at: AFTER });

type Looked = { readonly deps: RewriteDeps; readonly folders: ReadonlyArray<string> };

// The folders that the program lists are kept, in order.
const storeWith = (rows: string, note: ReadonlyArray<string>): Looked => {
  const folders: string[] = [];
  const store = createStoreFake({ outputs: { [RUNS]: [{ path: RUN, modifiedAt: AFTER }], [`${STORE}/To Do/Garden`]: [{ path: 'undated/Buy seeds.md', modifiedAt: AFTER }] } });
  const files = createFilesFake({ texts: { [`${RUNS}/${RUN}`]: rows, [`${STORE}/${NOTE}`]: ['---', ...note, '---', '', '# Buy seeds', ''].join('\n') } });
  const listFiles: typeof store.listFiles = async (folder) => {
    folders.push(folder);
    return store.listFiles(folder);
  };
  return { deps: { files, store: { ...store, listFiles }, storeFolder: STORE }, folders };
};

const rowOf = (key: string, kind: string): string => `${JSON.stringify({ source_kind: 'todo', key, kind, what: [] })}\n`;

describe('a task that changed at the very time of the last run', () => {
  const note = [`last_modified: "${AT_CURSOR}"`, 'task_id: id-1'];

  it('is news when its note was only moved', async () => {
    const { deps } = storeWith(rowOf('id-1', 'moved'), note);

    expect([...(await rewrittenTasks(deps, [changed(NOTE)], CURSOR))]).toEqual([]);
  });

  it('is news in a list that is new', async () => {
    const { deps } = storeWith(rowOf('id-1', 'added'), note);

    expect(await newTaskLists(deps, [changed(NOTE)], CURSOR)).toEqual({ lists: [], older: new Set() });
  });
});

describe('a note with more than one id', () => {
  const note = ['last_modified: "2026-12-01T09:00:00Z"', 'task_id: id-1', 'event_id: id-2'];

  it('is news when only one of them changed', async () => {
    const { deps } = storeWith(rowOf('id-2', 'updated'), note);

    expect([...(await rewrittenTasks(deps, [changed(NOTE)], CURSOR))]).toEqual([]);
  });

  it('makes no new list when only one of them is new', async () => {
    const { deps } = storeWith(rowOf('id-2', 'added'), note);

    expect(await newTaskLists(deps, [changed(NOTE)], CURSOR)).toEqual({ lists: [], older: new Set() });
  });
});

describe('a run with no changed task', () => {
  it('reads no change file for the tasks', async () => {
    const { deps, folders } = storeWith('', ['task_id: id-1']);
    const others = [changed('Planner/Team/Card.md')];

    await rewrittenTasks(deps, others, CURSOR);
    await newTaskLists(deps, others, CURSOR);

    expect(folders).toEqual([]);
  });
});
