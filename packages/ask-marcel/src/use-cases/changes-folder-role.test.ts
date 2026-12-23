import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';

const HOME = 'work/.marcel';
const STORE = `${HOME}/store`;
const SNAPSHOT = 'state/messages-2026-12-21T08-00-00Z.jsonl';
const COLLECT = 'work/collect.json';

const inFolder = (folder: string, folderRole?: string): IndexedMessage => ({
  key: '<n1@mail>',
  utc: '2026-12-20T09:00:00Z',
  direction: 'received',
  from: 'Ann Example',
  subject: 'Note',
  folder,
  ...(folderRole !== undefined && { folderRole }),
  flag: '',
  categories: [],
  importance: 'normal',
  note: 'Mailbox/note.md',
  to: [],
  position: '1/1',
});

// The counts of `changes` when the last run saw the messages of `before` and the store has those of `now`.
const run = async (
  before: ReadonlyArray<IndexedMessage>,
  now: ReadonlyArray<IndexedMessage>
): Promise<string | { readonly owner: number; readonly emptied: number | undefined }> => {
  const texts = {
    [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-12-22T08:00:00.000Z', sources: [], agentPlugins: [] }),
    [`${HOME}/state.json`]: JSON.stringify({ cursor: '2026-12-21T08:00:00.000Z', snapshot: SNAPSHOT }),
  };
  const store = createStoreFake({ indexes: { [`${HOME}/${SNAPSHOT}`]: before, [`${STORE}/Mailbox/_meta/messages.jsonl`]: now } });
  const places = { home: HOME, storeFolder: STORE, workspace: 'work', marker: `${HOME}/store-sync.json` };
  const clock = createClockFake('2026-12-22T08:05:00.000Z', 0);
  const found = await createChanges({ files: createFilesFake({ texts }), store, clock, logger: createLoggerFake(), plugins: [], accounted: [], ...places })(COLLECT);
  return found.ok ? { owner: found.value.owner, emptied: found.value.emptied } : found.error.message;
};

const EMPTIED = { owner: 0, emptied: 1 };
const OWNER_CHANGE = { owner: 1, emptied: undefined };

describe('a mail that is gone, in a store that gives the role of each folder', () => {
  it('left the deleted mails: no owner change, in each language and in a folder inside Deleted Items', async () => {
    for (const folder of ['Gelöschte Elemente', 'Éléments supprimés', '已删除邮件', 'Deleted Items', 'Old offers']) {
      expect([folder, await run([inFolder(folder, 'deleted')], [])]).toEqual([folder, EMPTIED]);
    }
  });

  it('left another folder: an owner change, also from the junk and from an own folder with the name Deleted Items', async () => {
    expect(await run([inFolder('Posteingang', '')], [])).toEqual(OWNER_CHANGE);
    expect(await run([inFolder('Courrier indésirable', 'junk')], [])).toEqual(OWNER_CHANGE);
    expect(await run([inFolder('Deleted Items', '')], [])).toEqual(OWNER_CHANGE);
  });
});

describe('a store from before the folder roles', () => {
  it('decides by the name Deleted Items, as before', async () => {
    expect(await run([inFolder('Deleted Items')], [])).toEqual(EMPTIED);
    expect(await run([inFolder('Gelöschte Elemente')], [])).toEqual(OWNER_CHANGE);
  });

  it('the first run that sees the roles counts no change for them', async () => {
    expect(await run([inFolder('Gelöschte Elemente')], [inFolder('Gelöschte Elemente', 'deleted')])).toEqual({ owner: 0, emptied: undefined });
  });
});
