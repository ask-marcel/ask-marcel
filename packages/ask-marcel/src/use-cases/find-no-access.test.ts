import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { StoreFakeSeed } from '../test-helpers/store-fake.ts';
import type { NoAccessFound } from './find-no-access.ts';
import { findNoAccess } from './find-no-access.ts';

const STORE = 'work/.marcel/store';
const HOME = 'work/.marcel';
const KNOWN = `${HOME}/no-access-whole.json`;
const CURSOR = '2026-12-02T08:00:00.000Z';
const AT = '2026-12-03T09:00:00.000Z';
const NOW = new Date('2026-12-03T09:05:00.000Z');
const FIRST = '_runs/2026-12-02T10-00-00.000Z/problems.jsonl';
const SECOND = '_runs/2026-12-03T08-00-00.000Z/problems.jsonl';

// One no-access row of ask-marcel-office-sync, version 1. Made-up names.
const rowOf = (fields: Readonly<Record<string, unknown>>): string =>
  JSON.stringify({
    version: 1,
    run: '2026-12-02T10:00:00.000Z',
    source_kind: 'chats',
    source: 'Chats',
    list: 'no-access',
    place: 'Project chat',
    day: '2026-12-02',
    item: 'plan.xlsx',
    kind: 'accessDenied',
    message: 'no access',
    message_id: '1733100000000',
    url: 'https://example.com/plan',
    ...fields,
  });
const PLAN = { sourceKind: 'chats', source: 'Chats', place: 'Project chat', day: '2026-12-02', file: 'plan.xlsx', messageId: '1733100000000', url: 'https://example.com/plan' };
const WHOLE_ROW = rowOf({ place: 'Budget chat', day: null, item: 'Budget chat', message_id: null, url: null });
const WHOLE = { sourceKind: 'chats', source: 'Chats', place: 'Budget chat' };

const fileAt = (path: string, modifiedAt: string): { readonly path: string; readonly modifiedAt: string } => ({ path, modifiedAt });

// The texts of the store are keyed from the store folder; the known file by its full path. A null cursor is the first run.
const find = async (texts: Readonly<Record<string, string>>, store: StoreFakeSeed, cursor: string | null = CURSOR, files: FilesFakeSeed = {}): Promise<NoAccessFound> => {
  const seeded = Object.fromEntries(Object.entries(texts).map(([path, text]) => [path === KNOWN ? path : `${STORE}/${path}`, text]));
  return findNoAccess(
    { files: createFilesFake({ ...files, texts: seeded }), store: createStoreFake(store), storeFolder: STORE, home: HOME },
    { cursor: cursor ?? undefined, at: AT, now: NOW }
  );
};

describe('the files and places with no access, from the problem files of ask-marcel-office-sync', () => {
  it('a problem file written after the cursor gives its files and its full chats, and the chat becomes known', async () => {
    const found = await find({ [FIRST]: [rowOf({}), WHOLE_ROW].join('\n') }, { files: [fileAt(FIRST, '2026-12-02T10:05:00.000Z')] });

    expect(found.list).toEqual({ files: [PLAN], whole: [WHOLE], unread: [], gap: false });
    expect(JSON.parse(found.knownText)).toEqual({ places: [{ ...WHOLE, firstSeen: AT, lastSeen: AT }] });
  });

  it('a problem file written at or before the cursor does not count; a run that started before the cursor and ended after it counts', async () => {
    const files = [fileAt(FIRST, CURSOR), fileAt(SECOND, '2026-12-02T08:00:00.001Z')];
    const texts = { [FIRST]: rowOf({ item: 'old.xlsx' }), [SECOND]: rowOf({}) };

    const found = await find(texts, { files });

    expect(found.list.files).toEqual([PLAN]);
  });

  it('at the first run, with no cursor, each problem file counts, in the order of the runs', async () => {
    const files = [fileAt(SECOND, '2026-12-03T08:05:00.000Z'), fileAt(FIRST, '2026-11-20T10:05:00.000Z')];
    const texts = { [FIRST]: rowOf({ item: 'old.xlsx' }), [SECOND]: rowOf({}) };

    const found = await find(texts, { files }, null);

    expect(found.list.files.map((file) => file.file)).toEqual(['old.xlsx', 'plan.xlsx']);
  });

  it('only the problem files of the run folders are read, not a change file, a report or a note', async () => {
    const files = ['_runs/2026-12-03T08-00-00.000Z/changes.jsonl', 'Chats/_sync-report.md', 'Chats/Project chat/2026-12-03.md'].map((path) => fileAt(path, AT));

    const found = await find({}, { files }, CURSOR, { failReadAt: files.map((file) => `${STORE}/${file.path}`) });

    expect(found.list).toEqual({ files: [], whole: [], unread: [], gap: false });
  });

  it('a full chat that a run already showed is not shown again, and its last time moves', async () => {
    const known = JSON.stringify({ places: [{ ...WHOLE, firstSeen: '2026-11-30T09:00:00.000Z', lastSeen: '2026-12-01T09:00:00.000Z' }] });

    const found = await find({ [SECOND]: WHOLE_ROW, [KNOWN]: known }, { files: [fileAt(SECOND, AT)] });

    expect(found.list.whole).toEqual([]);
    expect(JSON.parse(found.knownText)).toEqual({ places: [{ ...WHOLE, firstSeen: '2026-11-30T09:00:00.000Z', lastSeen: AT }] });
  });

  it('a problem file that cannot be read is named with the cause, and the others are read', async () => {
    const files = [fileAt(FIRST, AT), fileAt(SECOND, AT)];

    const found = await find({ [SECOND]: rowOf({}) }, { files }, CURSOR, { failReadAt: [`${STORE}/${FIRST}`] });

    expect(found.list.files).toEqual([PLAN]);
    expect(found.list.unread).toEqual([{ path: FIRST, why: `the problem file cannot be read: read-failed: cannot read ${STORE}/${FIRST}` }]);
  });

  it('a store that cannot be listed is named, gives no entry, and keeps the known places as they were', async () => {
    const known = [{ ...WHOLE, firstSeen: '2026-11-30T09:00:00.000Z', lastSeen: '2026-12-01T09:00:00.000Z' }];

    const found = await find({ [KNOWN]: JSON.stringify({ places: known }) }, { failListWith: { kind: 'read-failed', path: STORE, message: 'busy' } });

    expect(found.list).toEqual({ files: [], whole: [], unread: [{ path: STORE, why: 'the store cannot be listed: read-failed: busy' }], gap: false });
    expect(JSON.parse(found.knownText)).toEqual({ places: known });
  });

  it('a cursor older than the 30 days of the run folders is a possible gap; the first run and a cursor of 30 days are not', async () => {
    const old = await find({}, { files: [] }, '2026-11-03T09:04:59.000Z');
    const limit = await find({}, { files: [] }, '2026-11-03T09:05:00.000Z');
    const first = await find({}, { files: [] }, null);

    expect([old.list.gap, limit.list.gap, first.list.gap]).toEqual([true, false, false]);
  });
});
