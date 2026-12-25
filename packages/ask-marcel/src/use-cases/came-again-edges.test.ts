import { describe, expect, it } from 'bun:test';
import type { Change } from '../domain/changes.ts';
import { err, ok } from '../domain/result.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { CameAgain } from './came-again.ts';
import { cameAgain } from './came-again.ts';
import type { Store } from './ports/store.ts';

// The team `t2` was in the folder `Teams/Sales` of another team, and has the folder `Teams/Sales-4f1c09ab` now.
const [ROOT, FIRST, SECOND, OLD] = ['store', 'Teams/Sales', 'Teams/Sales-4f1c09ab', '2026-10-01T09:00:00Z'];
const [CURSOR, NOW] = [Date.parse('2026-12-01T08:01:00Z'), '2026-12-02T07:00:00.000Z'];
const [POST, GARDEN] = [`${SECOND}/p1.md`, 'Teams/Garden/g1.md'];

const post = ['---', 'team_id: t2', 'post_id: p1', `last_modified: "${OLD}"`, '---', ''].join('\n');
const recordOf = (id: string, name: string): string => JSON.stringify({ source: { kind: 'team', id, name } });
const rowOf = (path: string, key: string): string => `${JSON.stringify({ run: NOW, path, key, kind: 'added', when: OLD })}\n`;
const fileAt = (path: string): Change => ({ source: 'file', group: 'news', kind: 'changed', path, at: NOW });

type Copy = { readonly texts?: Readonly<Record<string, string>>; readonly inFirst?: ReadonlyArray<string>; readonly isLocked?: boolean; readonly unread?: string };
const lookAt = async (paths: ReadonlyArray<string>, { texts = {}, inFirst = [], isLocked = false, unread }: Copy = {}): Promise<CameAgain> => {
  const files = createFilesFake({
    texts: {
      [`${ROOT}/${FIRST}/.sync-state.json`]: recordOf('t1', 'Sales'),
      [`${ROOT}/${SECOND}/.sync-state.json`]: recordOf('t2', 'Sales'),
      [`${ROOT}/Teams/Garden/.sync-state.json`]: recordOf('t3', 'Garden'),
      [`${ROOT}/_runs/now/changes.jsonl`]: `${rowOf(POST, 'p1')}${rowOf(GARDEN, 'g1')}`,
      [`${ROOT}/${POST}`]: post,
      [`${ROOT}/${GARDEN}`]: post,
      ...texts,
    },
    entries: { [`${ROOT}/Teams`]: ['Sales', 'Sales-4f1c09ab', 'Garden'].map((name) => ({ name, isFolder: true, modifiedAt: NOW })) },
    ...(unread !== undefined && { failReadAt: [`${ROOT}/${unread}`] }),
  });
  const listed: Readonly<Record<string, ReadonlyArray<string>>> = { [`${ROOT}/_runs`]: ['now/changes.jsonl'], [`${ROOT}/${FIRST}`]: inFirst };
  const listFiles: Store['listFiles'] = async (folder) =>
    isLocked && folder === `${ROOT}/${FIRST}`
      ? err({ kind: 'read-failed', path: folder, message: 'locked' })
      : ok((listed[folder] ?? []).map((path) => ({ path, modifiedAt: NOW })));
  return cameAgain(
    { files, store: { ...createStoreFake(), listFiles }, storeFolder: ROOT },
    paths.map((path) => fileAt(path)),
    CURSOR,
    CURSOR
  );
};
const NOTHING: CameAgain = { folders: [], told: new Set(), counts: new Map() };

describe('the notes of a team that the folder of another one still holds', () => {
  it('count the post that came a second time, and no note of a third team', async () => {
    const found = await lookAt([POST, GARDEN], { inFirst: ['p1.md'], texts: { [`${ROOT}/${FIRST}/p1.md`]: post } });

    expect(found).toEqual({ folders: [SECOND], told: new Set([POST]), counts: new Map([['Teams/Sales', 1]]) });
  });

  it.each<[string, Copy]>([
    ['the folder has no note', {}],
    ['the folder cannot be listed', { isLocked: true }],
    ['its note cannot be read', { inFirst: ['p1.md'], unread: `${FIRST}/p1.md` }],
    ['the file with the same ids is no note', { inFirst: ['p1.txt'], texts: { [`${ROOT}/${FIRST}/p1.txt`]: post } }],
  ])('prove nothing when %s', async (_, copy) => {
    expect(await lookAt([POST], copy)).toEqual(NOTHING);
  });
});
