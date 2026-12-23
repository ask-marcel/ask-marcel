import { describe, expect, it } from 'bun:test';
import { withNoAccess } from '../domain/no-access-whole.ts';
import type { WholePlace } from '../domain/problem-file.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { closePlaces, findNoAccess, keepPlacesShown } from './find-no-access.ts';

// Two chats, or two channels, can have one name. ask-marcel-office-sync 0.4.0 gives their id, and 0.3.0 gives none.
const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
type Ids = { readonly chat_id?: string; readonly team_id?: string; readonly channel_id?: string };

const row = (place: string, ids: Ids = {}, more: object = {}): string => {
  const kind = ids.channel_id === undefined ? { source_kind: 'chats', source: 'Chats' } : { source_kind: 'team', source: 'Garden' };
  const fields = { version: 1, ...kind, list: 'no-access', place, day: null, item: place, kind: 'accessDenied', message: 'no access', message_id: null, url: null };
  return JSON.stringify({ ...fields, ...more, ...ids });
};
const [ONE, TWO] = [row('Budget', { chat_id: 'a' }), row('Budget', { chat_id: 'b' })];
const OLD = row('Budget');
const failed = (ids: Ids): string => row('Budget', ids, { list: 'failed', place: null, message: 'its messages could not be read: TooManyRequests' });

const time = (clock: number, minute: number): string => `2026-12-23T${String(clock).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000Z`;

// The whole run at an hour: its updates one after the other, each with its rows. Gives the ids of the places that it tells.
const runAt = async (files: FilesFake, hour: number, ...updates: ReadonlyArray<ReadonlyArray<string>>): Promise<ReadonlyArray<string>> => {
  const paths: string[] = [];
  for (const [index, rows] of updates.entries()) {
    const path = `_runs/${time(hour, index).replaceAll(':', '-')}/problems.jsonl`;
    await files.writeText(`${STORE}/${path}`, rows.join('\n'));
    await files.writeText(`${STORE}/.last-update.json`, JSON.stringify({ at: time(hour, index) }));
    paths.push(path);
  }
  const [startedAt, at, store] = [time(hour, 0), time(hour, 30), createStoreFake({ files: paths.map((path) => ({ path, modifiedAt: time(hour, 20) })) })];
  const found = await findNoAccess({ files, store, storeFolder: STORE, home: HOME }, { cursor: time(hour - 1, 30), startedAt, at, now: new Date(at) });
  const list = `${HOME}/runs/${hour}.json`;
  await files.writeText(list, JSON.stringify(found.list));
  for (const [path, text] of found.writes) await files.writeText(path, text);
  await keepPlacesShown(files, HOME, list, startedAt);
  await closePlaces(files, HOME, startedAt);
  return found.list.whole.map(({ id = 'no id' }) => id);
};

describe('two chats or channels with one name that refuse the owner', () => {
  it('are told each, also when the second one refuses later', async () => {
    const files = createFilesFake();

    expect(await runAt(files, 2, [ONE])).toEqual(['a']);
    expect(await runAt(files, 3, [ONE, TWO])).toEqual(['b']);
    expect(await runAt(files, 4, [ONE, TWO])).toEqual([]);
  });

  it('are two channels, by the id of the channel', async () => {
    const files = createFilesFake();
    const [first, second] = [row('Planning', { team_id: 't', channel_id: 'x' }), row('Planning', { team_id: 't', channel_id: 'y' })];

    expect(await runAt(files, 2, [first])).toEqual(['x']);
    expect(await runAt(files, 3, [first, second])).toEqual(['y']);
  });

  it('get their access back each by itself', async () => {
    const files = createFilesFake();
    await runAt(files, 2, [ONE, TWO]);
    expect(await runAt(files, 3, [ONE])).toEqual([]);

    expect(await runAt(files, 4, [ONE, TWO])).toEqual(['b']);
  });

  it('are asked each by itself: when one of them failed, the other one can have its access back', async () => {
    const files = createFilesFake();
    await runAt(files, 2, [ONE, TWO]);
    await runAt(files, 3, [failed({ chat_id: 'a' })]);

    expect(await runAt(files, 4, [ONE, TWO])).toEqual(['b']);
  });
});

describe('a chat that the store named with no id before', () => {
  it('is the same one when one chat has its name', async () => {
    const files = createFilesFake();
    expect(await runAt(files, 2, [OLD])).toEqual(['no id']);

    expect(await runAt(files, 3, [ONE])).toEqual([]);
    expect(await runAt(files, 4, [ONE, TWO])).toEqual(['b']);
  });

  it('is told again when two chats have its name, because nobody knows which one it was', async () => {
    const files = createFilesFake();
    await runAt(files, 2, [OLD]);

    expect(await runAt(files, 3, [ONE, TWO])).toEqual(['a', 'b']);
    expect(await runAt(files, 4, [ONE, TWO])).toEqual([]);
  });

  it('is told again when the other chat with its name failed, because nobody knows which one it was', async () => {
    const files = createFilesFake();
    await runAt(files, 2, [OLD]);

    expect(await runAt(files, 3, [failed({ chat_id: 'a' }), TWO])).toEqual(['b']);
    expect(await runAt(files, 4, [failed({ chat_id: 'a' }), TWO])).toEqual([]);
  });

  it('is the same one when a chat with another name failed, or the same chat, or a failure has no id', async () => {
    const other = row('Lunch', { chat_id: 'c' }, { list: 'failed', place: null, message: 'its messages could not be read: TooManyRequests' });
    for (const updates of [[[other, ONE]], [[ONE], [failed({ chat_id: 'a' })]], [[failed({}), ONE]]]) {
      const files = createFilesFake();
      await runAt(files, 2, [OLD]);

      expect(await runAt(files, 3, ...updates)).toEqual([]);
    }
  });

  it('is one chat when both versions named it after the last run, or when an older version names it later', async () => {
    const files = createFilesFake();

    expect(await runAt(files, 2, [OLD], [ONE])).toEqual(['a']);
    expect(await runAt(files, 3, [OLD])).toEqual([]);
    expect(await runAt(files, 4, [ONE])).toEqual([]);
  });

  it('is still untold with its id when nobody continued the scheduled run that named it', async () => {
    const files = createFilesFake();
    await runAt(files, 2, [OLD]);
    await files.writeText(`${HOME}/pending-run.json`, JSON.stringify({ run: `${HOME}/runs/2026-12-23T02-00-00Z` }));

    expect(await runAt(files, 3, [ONE])).toEqual(['a']);
  });

  it('did not get its access back when it failed', async () => {
    const files = createFilesFake();
    await runAt(files, 2, [ONE]);
    await runAt(files, 3, [failed({})]);

    expect(await runAt(files, 4, [ONE])).toEqual([]);
  });
});

const linesOf = (places: ReadonlyArray<WholePlace>): ReadonlyArray<string> =>
  withNoAccess('# T\n\nend', places)
    .split('\n')
    .filter((line) => line.startsWith('- '));

describe('the digest', () => {
  it('has one line with the number for chats or channels with one name', () => {
    const chat = { sourceKind: 'chats', source: 'Chats', place: 'Budget' };
    const channel = { sourceKind: 'team', source: 'Garden', place: 'Planning' };

    expect(
      linesOf([
        { ...chat, id: 'a' },
        { ...channel, id: 'x' },
        { ...chat, id: 'b' },
        { ...channel, id: 'y' },
        { ...chat, id: 'c', place: 'Lunch' },
      ])
    ).toEqual(['- Chats: Budget (2 chats with this name)', '- Garden: Planning (2 channels with this name)', '- Chats: Lunch']);
  });

  it('counts each chat that has no line', () => {
    const places = Array.from({ length: 30 }, (_, index) => ({ sourceKind: 'chats', source: 'Chats', place: `Chat ${index}` }));
    const same = ['a', 'b'].map((id) => ({ sourceKind: 'chats', source: 'Chats', place: 'Budget', id }));

    expect(linesOf([...places, ...same]).at(-1)).toBe('- And 2 more.');
  });
});
