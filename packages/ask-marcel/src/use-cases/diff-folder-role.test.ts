import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createDiff } from './diff.ts';

const HOME = 'work/.marcel';
const STORE = `${HOME}/store`;
const COLLECT = 'work/collect.json';
const SNAPSHOTS = `${HOME}/learn/snapshots`;
const LAST = '2026-12-21T08-00-00Z';
const DRAFT_FILE = `${Buffer.from('AAMk-draft-1').toString('hex')}.json`;
const DRAFT = { id: 'AAMk-draft-1', internetMessageId: '<d1@mail>', subject: 'Re: Offer', to: ['ann@example.com'], cc: [], text: 'Hello Ann,\nYes.' };

// The kinds of the facts for a draft of the last run that the owner changed, and that is in this folder now.
const factsFor = async (folder: string, folderRole?: string): Promise<ReadonlyArray<string>> => {
  const now: IndexedMessage = {
    key: DRAFT.internetMessageId,
    utc: '2026-12-21T09:00:00Z',
    direction: 'draft',
    from: 'Owner',
    subject: DRAFT.subject,
    folder,
    ...(folderRole !== undefined && { folderRole }),
    flag: '',
    categories: [],
    importance: 'normal',
    note: 'Mailbox/note.md',
    to: DRAFT.to,
    position: '1/1',
  };
  const files = createFilesFake({
    texts: {
      [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-12-22T08:00:00.000Z', sources: [], agentPlugins: [] }),
      [`${SNAPSHOTS}/${LAST}/meta.json`]: JSON.stringify({ signature: 'Owner Name', takenAt: '2026-12-21T08:30:00.000Z' }),
      [`${SNAPSHOTS}/${LAST}/${DRAFT_FILE}`]: JSON.stringify(DRAFT),
    },
    entries: { [SNAPSHOTS]: [{ name: LAST, isFolder: true, modifiedAt: '2026-12-21T08:30:00.000Z' }] },
    folders: { [`${SNAPSHOTS}/${LAST}`]: [DRAFT_FILE, 'meta.json'] },
  });
  const store = createStoreFake({ indexes: { [`${STORE}/Mailbox/_meta/messages.jsonl`]: [now] }, messageTexts: { [`${STORE}/Mailbox/note.md#1`]: 'Hello Ann,\nNo.' } });
  const clock = createClockFake('2026-12-22T08:05:00.000Z', 0);
  const done = await createDiff({ files, store, clock, logger: createLoggerFake(), home: HOME, storeFolder: STORE })(COLLECT);
  if (!done.ok) return [done.error.message];
  const lines = (files.written[done.value.factsFile] ?? '').split('\n').filter((line) => line !== '');
  return lines.map((line) => (JSON.parse(line) as { readonly kind: string }).kind);
};

describe('a draft of an earlier run, in a store that gives the role of each folder', () => {
  it('is deleted in each language, and in a folder inside Deleted Items', async () => {
    for (const folder of ['Gelöschte Elemente', 'Éléments supprimés', '已删除邮件', 'Deleted Items', 'Old offers']) {
      expect([folder, await factsFor(folder, 'deleted')]).toEqual([folder, ['draft-deleted']]);
    }
  });

  it('is still open in a folder with a different role or with none, also in an own folder with the name Deleted Items', async () => {
    expect(await factsFor('Entwürfe', '')).toEqual(['draft-changed']);
    expect(await factsFor('Courrier indésirable', 'junk')).toEqual(['draft-changed']);
    expect(await factsFor('Deleted Items', '')).toEqual(['draft-changed']);
  });
});

describe('a draft of an earlier run, in a store from before the folder roles', () => {
  it('is deleted only in the folder with the name Deleted Items, as before', async () => {
    expect(await factsFor('Deleted Items')).toEqual(['draft-deleted']);
    expect(await factsFor('Gelöschte Elemente')).toEqual(['draft-changed']);
  });
});
