import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { findChanges } from './find-changes.ts';

const [HOME, STORE] = ['work/.auto-chef', 'work/.auto-chef/store'];
const CURSOR = '2026-12-21T08:00:00.000Z';
const AFTER = '2026-12-21T09:00:00.000Z';
const CARD = 'Planner/Card.md';
const OUTPUT = { plugin: 'tickets', folder: 'data/tickets' };

const draft = (name: string): IndexedMessage => ({
  key: `<${name}@mail>`,
  messageId: `id-${name}`,
  utc: AFTER,
  direction: 'draft',
  from: 'Owner',
  subject: name,
  folder: 'Drafts',
  flag: '',
  categories: [],
  importance: 'normal',
  note: `Mailbox/${name}.md`,
  to: [],
  position: '1/1',
});

const changed = (path: string): { readonly path: string; readonly modifiedAt: string } => ({ path, modifiedAt: AFTER });

// The changes after these lines of the write log, by mail subject or path, and the files of the store that were read.
const find = async (log: ReadonlyArray<Readonly<Record<string, unknown>>>): Promise<{ readonly left: ReadonlyArray<string>; readonly read: ReadonlyArray<string> }> => {
  const card = '---\ntask_id: id-card\n---\n';
  const texts = { [`${HOME}/writes.jsonl`]: log.map((line) => JSON.stringify(line)).join('\n'), [`${STORE}/${CARD}`]: card, [`${STORE}/${OUTPUT.folder}/new.md`]: card };
  const files = createFilesFake({ texts });
  const read: string[] = [];
  const readText: typeof files.readText = async (path) => {
    if (path.startsWith(STORE)) read.push(path);
    return files.readText(path);
  };
  const store = createStoreFake({ indexes: { [`${HOME}/snapshot`]: [] }, files: [changed(CARD)], outputs: { [OUTPUT.folder]: [changed('new.md')] } });
  const access = { files: { ...files, readText }, store, home: HOME, storeFolder: STORE };
  const index = { messages: [draft('first'), draft('second')], badLines: 0 };
  const found = await findChanges(access, { cursor: CURSOR, snapshot: 'snapshot' }, index, [OUTPUT], undefined);
  return { left: found.ok ? found.value.changes.map((change) => (change.source === 'mail' ? change.subject : `${change.source} ${change.path}`)) : [found.error.message], read };
};

describe('the changes that are left when the own writes of the run are taken out', () => {
  it('an id in the log takes out its own mail only, or its own note, and never a file of a plugin', async () => {
    const all = await find([]);
    const mail = await find([{ at: AFTER, id: 'id-first' }]);
    const note = await find([{ at: AFTER, id: 'id-card' }]);

    expect(all.left).toHaveLength(4);
    expect(mail.left).toEqual(all.left.filter((one) => one !== 'first'));
    expect(note.left).toEqual(all.left.filter((one) => !one.endsWith(CARD)));
  });

  it('no note of the store is read when no write after the cursor has an id', async () => {
    const { read } = await find([
      { at: CURSOR, id: 'id-card' },
      { at: AFTER, key: '<other@mail>' },
      { at: AFTER, id: 5 },
    ]);
    const withId = await find([{ at: AFTER, id: 'id-card' }]);

    expect(read).toEqual([]);
    expect(withId.read).toEqual([`${STORE}/${CARD}`]);
  });
});
