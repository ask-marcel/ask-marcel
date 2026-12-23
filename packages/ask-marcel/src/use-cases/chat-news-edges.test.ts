import { describe, expect, it } from 'bun:test';
import type { Change, FileChange } from '../domain/changes.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { ChatNews } from './chat-news.ts';
import { withChatMessages } from './chat-news.ts';

const [NOTE, OTHER] = ['Chats/Garden/2026-12-01.md', 'Chats/Roof/2026-12-01.md'];
const [AT, ALL] = ['2026-12-01T09:01:00.000Z', 'all, the store does not say which are new'];
const EXACT = 'from 08:05 on, first message_id `m5`';
const CURSOR = Date.parse('2026-12-01T08:00:00.000Z');
const RUN = '2026-12-01T09-00-00.000Z/changes.jsonl';

const noteChange = (path: string): FileChange => ({ source: 'file', group: 'news', kind: 'changed', path, at: AT });
const PLUGIN: Change = { source: 'plugin', group: 'news', kind: 'changed', plugin: 'tickets', path: NOTE, at: AT };

// The store has one change file after the cursor, with a row for `NOTE`, and the older folders `runs`.
const judged = async (changes: ReadonlyArray<Change>, now: string, runs: ReadonlyArray<string> = []): Promise<ChatNews> => {
  const text = '### 08:05 · Sam Lee\n\nmessage_id `m5`\n';
  const texts = { [`store/${NOTE}`]: text, [`store/${OTHER}`]: text.replace('m5', 'r5'), [`store/_runs/${RUN}`]: JSON.stringify({ path: NOTE, new_message_ids: ['m5'] }) };
  const listed = [{ path: RUN, modifiedAt: AT }, ...runs.map((path) => ({ path, modifiedAt: '2026-11-01T09:00:00.000Z' }))];
  const store = createStoreFake({ indexes: {}, outputs: { 'store/_runs': listed } });
  return withChatMessages({ files: createFilesFake({ texts }), store, storeFolder: 'store' }, changes, CURSOR, new Date(now));
};

describe('the changes with the messages to read', () => {
  it('are exact when the change files name each note', async () => {
    expect(await judged([noteChange(NOTE)], AT)).toEqual({ changes: [{ ...noteChange(NOTE), messages: EXACT }], isExact: true });
  });

  it('are not exact when one note has no row', async () => {
    const { changes, isExact } = await judged([noteChange(NOTE), noteChange(OTHER)], AT);

    expect(changes).toEqual([
      { ...noteChange(NOTE), messages: EXACT },
      { ...noteChange(OTHER), messages: ALL },
    ]);
    expect(isExact).toBe(false);
  });

  it('leave the file of a plugin alone, whatever its path is', async () => {
    expect(await judged([PLUGIN], AT)).toEqual({ changes: [PLUGIN], isExact: false });
    expect(await judged([noteChange(NOTE), PLUGIN], AT)).toEqual({ changes: [{ ...noteChange(NOTE), messages: EXACT }, PLUGIN], isExact: true });
  });

  it('are exact after a long pause only when a run folder from before the cursor is still there', async () => {
    const LATER = '2026-12-20T09:01:00.000Z';

    expect(await judged([noteChange(NOTE)], LATER)).toMatchObject({ isExact: false });
    expect(await judged([noteChange(NOTE)], LATER, ['2026-11-01T09-00-00.000Z/problems.jsonl'])).toMatchObject({ isExact: true });
  });
});
