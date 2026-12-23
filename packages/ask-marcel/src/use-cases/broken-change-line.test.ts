import { describe, expect, it } from 'bun:test';
import type { Change } from '../domain/changes.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { RewriteDeps } from './group-rewrites.ts';
import { rewrittenNotes } from './group-rewrites.ts';
import { newTaskLists } from './new-task-lists.ts';
import { rewrittenCards } from './planner-rewrites.ts';
import { rewrittenTasks } from './todo-rewrites.ts';

// In ask-marcel-office-sync 0.3.0 a full disk could cut a row, and the next row then stands on the same line. No later run gives that
// row again, so a file with such a line does not prove that an item is as before.
const STORE = 'work/.marcel/store';
const RUN = '2026-12-23T12-00-05.692Z/changes.jsonl';
const CURSOR = Date.parse('2026-12-22T11:00:00.000Z');
const NOW = new Date('2026-12-23T13:05:00.000Z');
const [CARD, TASK, THREAD] = ['Planner/Launch/Doing/Card.md', 'To Do/Tasks/2026-12-28/Task.md', 'Group inboxes/Garden/2026-12-01/Thread.md'];
const NOTES = {
  [CARD]: '---\ntask_id: k1\n---\n\n# Card\n',
  [TASK]: '---\nlast_modified: "2026-12-01T08:00:00Z"\ntask_id: t1\nlist_id: l1\n---\n\n# Task\n',
  [THREAD]: '---\nlast_message: "2026-12-01T09:00:00Z"\n---\n\n# Thread\n',
};
const NEWS = [CARD, TASK, THREAD].map((path): Change => ({ source: 'file', group: 'news', kind: 'changed', path, at: '2026-12-23T12:00:18.000Z' }));
const ROW = JSON.stringify({ source_kind: 'chats', key: 'c1', kind: 'updated', path: 'Chats/Budget/2026-12-23.md' });
const LOST = `{"source_kind":"todo","key":"t0","ki${JSON.stringify({ source_kind: 'group', key: 'g1', kind: 'updated', path: THREAD })}`;

const depsWith = (text: string): RewriteDeps => ({
  files: createFilesFake({ texts: { ...Object.fromEntries(Object.entries(NOTES).map(([path, note]) => [`${STORE}/${path}`, note])), [`${STORE}/_runs/${RUN}`]: text } }),
  store: createStoreFake({
    outputs: {
      [`${STORE}/_runs`]: [
        { path: '2026-12-22T10-00-10.515Z/changes.jsonl', modifiedAt: '2026-12-22T10:00:20.000Z' },
        { path: RUN, modifiedAt: '2026-12-23T12:00:18.000Z' },
      ],
      [`${STORE}/To Do/Tasks`]: [{ path: '2026-12-28/Task.md', modifiedAt: '2026-12-23T12:00:18.000Z' }],
    },
  }),
  storeFolder: STORE,
});
const leftOut = async (text: string): Promise<ReadonlyArray<string>> => {
  const deps = depsWith(text);
  return [...(await rewrittenCards(deps, NEWS, CURSOR, NOW)), ...(await rewrittenTasks(deps, NEWS, CURSOR)), ...(await rewrittenNotes(deps, NEWS, CURSOR))];
};

describe('a change file with a line that is not valid JSON', () => {
  it('leaves out no card, no task and no group thread', async () => {
    expect(await leftOut(`${ROW}\n`)).toEqual([CARD, TASK, THREAD]);
    expect(await leftOut(`${ROW}\n\n${ROW}\n`)).toEqual([CARD, TASK, THREAD]);
    expect(await leftOut(`${ROW}\n${LOST}\n${ROW}\n`)).toEqual([]);
    expect(await leftOut(`${ROW}\n${LOST}\n`)).toEqual([]);
    expect(await leftOut(`${ROW}\n7\n`)).toEqual([]);
  });

  it('still proves it for a task and a thread when only its end is cut: the next run gives that row again', async () => {
    expect(await leftOut(`${ROW}\n${LOST}`)).toEqual([TASK, THREAD]);
  });

  it('still gives a list that is copied for the first time as one line', async () => {
    const added = JSON.stringify({ source_kind: 'todo', key: 't1', kind: 'added', path: TASK });

    expect(await newTaskLists(depsWith(`${LOST}\n${added}\n`), NEWS, CURSOR)).toEqual({ lists: [{ name: 'Tasks', open: 1 }], older: new Set([TASK]) });
  });
});
