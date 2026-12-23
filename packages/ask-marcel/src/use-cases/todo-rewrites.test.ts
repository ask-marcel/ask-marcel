import { describe, expect, it } from 'bun:test';
import type { Change } from '../domain/changes.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { rewrittenTasks } from './todo-rewrites.ts';

// The first update of ask-marcel-office-sync 0.3.0 puts each task with a due day one day early in the folder of its day.
const STORE = 'work/.marcel/store';
const RUNS = `${STORE}/_runs`;
const CURSOR = Date.parse('2026-12-22T08:00:00.000Z');
const AFTER = '2026-12-23T07:56:00.000Z';
const RUN = '2026-12-23T07-55-01.000Z/changes.jsonl';
const NOTE = 'To Do/Tasks/2026-12-24/Call Robin.md';
const BEFORE_CURSOR = 'last_modified: "2026-12-01T09:00:00Z"';

const changed = (path: string): Change => ({ source: 'file', group: 'news', kind: 'changed', path, at: AFTER });
const noteOf = (...lines: ReadonlyArray<string>): string => ['---', 'source: To Do - Tasks', ...lines, '---', '', '# Call Robin', ''].join('\n');
const row = (fields: Readonly<Record<string, unknown>>): string => `${JSON.stringify({ source_kind: 'todo', key: 'id-1', kind: 'moved', what: [], path: NOTE, ...fields })}\n`;

const judge = async (rows: string, note = noteOf(BEFORE_CURSOR, 'task_id: id-1'), path = NOTE): Promise<ReadonlyArray<string>> => {
  const files = createFilesFake({ texts: { [`${RUNS}/${RUN}`]: rows, [`${STORE}/${path}`]: note } });
  const store = createStoreFake({ outputs: { [RUNS]: [{ path: RUN, modifiedAt: AFTER }] } });
  return [...(await rewrittenTasks({ files, store, storeFolder: STORE }, [changed(path)], CURSOR))];
};

describe('a To Do note that the store update wrote again', () => {
  it('is not news when the run only put it in the folder of the right day', async () => {
    expect(await judge(row({ previous_path: 'To Do/Tasks/2026-12-23/Call Robin.md' }))).toEqual([NOTE]);
  });

  it('is not news when no row names the task: only its day of completion was corrected', async () => {
    expect(await judge(row({ key: 'id-2', kind: 'updated', what: ['due'] }))).toEqual([NOTE]);
  });

  it.each([
    ['its due day changed in To Do', row({ kind: 'updated', what: ['due'] })],
    ['it is new', row({ kind: 'added' })],
    ['it changed in one run and moved in a later one', row({ kind: 'updated', what: ['content'] }) + row({})],
    ['the row does not say what changed', row({ what: undefined })],
  ])('is news when %s', async (_, rows) => {
    expect(await judge(rows)).toEqual([]);
  });

  it.each([
    ['the task changed after the cursor', noteOf('last_modified: "2026-12-22T09:00:00Z"', 'task_id: id-1')],
    ['the note gives no time', noteOf('task_id: id-1')],
    ['the note gives no id', noteOf(BEFORE_CURSOR)],
  ])('is news when %s', async (_, note) => {
    expect(await judge(row({}), note)).toEqual([]);
  });

  it('a note of another source is not judged here', async () => {
    expect(await judge(row({}), undefined, 'Planner/Team/Card.md')).toEqual([]);
  });

  it('is news when the change file or the note cannot be read', async () => {
    const store = createStoreFake({ outputs: { [RUNS]: [{ path: RUN, modifiedAt: AFTER }] } });
    const noRows = createFilesFake({ texts: { [`${STORE}/${NOTE}`]: noteOf(BEFORE_CURSOR, 'task_id: id-1') } });
    const noNote = createFilesFake({ texts: { [`${RUNS}/${RUN}`]: row({}) } });

    for (const files of [noRows, noNote]) expect([...(await rewrittenTasks({ files, store, storeFolder: STORE }, [changed(NOTE)], CURSOR))]).toEqual([]);
  });
});
