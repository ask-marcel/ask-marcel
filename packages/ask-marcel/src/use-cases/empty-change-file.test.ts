import { describe, expect, it } from 'bun:test';
import type { Change } from '../domain/changes.ts';
import { renderItemBook } from '../domain/items.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { withChatMessages } from './chat-news.ts';
import { correctTaskDays } from './correct-task-days.ts';
import { rewrittenNotes } from './group-rewrites.ts';
import { rewrittenCards } from './planner-rewrites.ts';
import { rewrittenTasks } from './todo-rewrites.ts';

// ask-marcel-office-sync writes a change file only when an item changed, so one with no row lost its text, for example in a
// full disk. Then no program can tell which items changed.
const STORE = 'work/.marcel/store';
const RUNS = `${STORE}/_runs`;
const [EMPTY, GOOD] = ['2026-12-23T12-00-05.692Z/changes.jsonl', '2026-12-23T13-00-05.692Z/changes.jsonl'];
const FIRST_RUN = '2026-12-22T10-00-10.515Z/changes.jsonl';
const CURSOR = Date.parse('2026-12-22T11:00:00.000Z');
const NOW = new Date('2026-12-23T13:05:00.000Z');
const [CARD, TASK, THREAD, CHAT] = ['Planner/Launch/Doing/Card.md', 'To Do/Tasks/2026-12-28/Task.md', 'Group inboxes/Garden/2026-12-01/Thread.md', 'Chats/Budget/2026-12-23.md'];
const NOTES = {
  [CARD]: '---\nplan: Launch\ntask_id: k1\nplan_id: plan-1\nbucket_id: b1\n---\n\n# Card\n',
  [TASK]: '---\nlast_modified: "2026-12-01T08:00:00Z"\ntask_id: t1\nlist_id: l1\n---\n\n# Task\n',
  [THREAD]: '---\nlast_message: "2026-12-01T09:00:00Z"\n---\n\n# Thread\n',
  [CHAT]: '### 09:00 · Alex Roe\n\nmessage_id `m1`\n\nOld\n\n### 10:00 · Kim Poe\n\nmessage_id `m2`\n\nNew\n',
};
const CHAT_ROW = JSON.stringify({
  source_kind: 'chats',
  source: 'Chats',
  key: 'c1',
  kind: 'updated',
  path: CHAT,
  new_message_ids: ['m2'],
  edited_message_ids: [],
  removed_message_ids: [],
});

const changed = (path: string): Change => ({ source: 'file', group: 'news', kind: 'changed', path, at: '2026-12-23T13:00:18.000Z' });
const depsWith = (empty: string, good = CHAT_ROW, items = ''): Parameters<typeof rewrittenNotes>[0] => {
  const notes = Object.fromEntries(Object.entries(NOTES).map(([path, text]) => [`${STORE}/${path}`, text]));
  const files = createFilesFake({ texts: { ...notes, [`${RUNS}/${EMPTY}`]: empty, [`${RUNS}/${GOOD}`]: good, ['work/.marcel/items.json']: items, [`${RUNS}/${FIRST_RUN}`]: '' } });
  const runs = [
    { path: FIRST_RUN, modifiedAt: '2026-12-22T10:00:20.000Z' },
    { path: EMPTY, modifiedAt: '2026-12-23T12:00:18.000Z' },
    { path: GOOD, modifiedAt: '2026-12-23T13:00:18.000Z' },
  ];
  return { files, store: createStoreFake({ outputs: { [RUNS]: runs } }), storeFolder: STORE };
};
const leftOut = async (empty: string): Promise<ReadonlyArray<string>> => {
  const deps = depsWith(empty);
  const all = [CARD, TASK, THREAD].map((path) => changed(path));
  return [...(await rewrittenCards(deps, all, CURSOR, NOW)), ...(await rewrittenTasks(deps, all, CURSOR)), ...(await rewrittenNotes(deps, all, CURSOR))];
};
const chatWords = async (empty: string): Promise<string> => JSON.stringify(await withChatMessages(depsWith(empty), [changed(CHAT)], CURSOR, NOW));

describe('a change file with no text, after the last run', () => {
  it('leaves out no Planner card, no To Do task and no group thread', async () => {
    expect(await leftOut(CHAT_ROW)).toEqual([CARD, TASK, THREAD]);
    expect(await leftOut('')).toEqual([]);
    expect(await leftOut('\n')).toEqual([]);
  });

  it('gives each message of a changed chat note to read', async () => {
    expect(await chatWords(CHAT_ROW)).toContain('from 10:00 on');
    expect(await chatWords('')).toContain('all, the store does not say which are new');
  });

  it('does not stop the correction of a due day that another change file gives', async () => {
    const made = '2026-12-20T08:00:00.000Z';
    const item = {
      id: 1,
      kind: 'task',
      state: 'open',
      title: 'Call Robin',
      due: '2026-12-23',
      who: null,
      keys: { task: 't1' },
      links: {},
      since: made,
      updated: made,
      closed: null,
      why: null,
    } as const;
    const row = JSON.stringify({
      source_kind: 'todo',
      key: 't1',
      kind: 'moved',
      what: [],
      path: 'To Do/Tasks/2026-12-24/Call.md',
      previous_path: 'To Do/Tasks/2026-12-23/Call.md',
    });

    const fixes = await correctTaskDays({ ...depsWith('', row, renderItemBook({ nextId: 2, items: [item] })), home: 'work/.marcel' }, CURSOR);

    expect(fixes).toEqual({ ok: true, value: [{ id: 1, from: '2026-12-23', to: '2026-12-24', kept: false }] });
  });
});
