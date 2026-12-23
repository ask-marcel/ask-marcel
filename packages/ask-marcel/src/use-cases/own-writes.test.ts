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
type Outcome = { readonly left: ReadonlyArray<string>; readonly read: ReadonlyArray<string>; readonly marked: ReadonlyArray<string>; readonly own: number };
const find = async (log: ReadonlyArray<Readonly<Record<string, unknown>>>, modified = `last_modified: ${AFTER}\n`): Promise<Outcome> => {
  const card = `---\ntask_id: id-card\n${modified}---\n`;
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
  const marked = found.ok ? found.value.changes.flatMap((change) => (change.source === 'file' && change.maybeOwn === true ? change.path : [])) : [];
  const own = found.ok ? found.value.ownWrites : -1;
  return {
    marked,
    own,
    left: found.ok ? found.value.changes.map((change) => (change.source === 'mail' ? change.subject : `${change.source} ${change.path}`)) : [found.error.message],
    read,
  };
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

  it('an item that somebody changed more than 5 minutes after the write is news again', async () => {
    const write = { at: AFTER, id: 'id-card' };
    const near = await find([write], 'last_modified: "2026-12-21T09:05:00Z"\n');
    const late = await find([write], 'last_modified: 2026-12-21T09:05:01Z\n');
    const second = await find([write, { at: '2026-12-21T09:03:00.000Z', id: 'id-card' }], 'last_modified: 2026-12-21T09:05:01Z\n');

    expect([near.left.length, near.own]).toEqual([3, 1]);
    expect([late.left.length, late.own, late.marked]).toEqual([4, 0, []]);
    expect(late.left).toContain(`file ${CARD}`);
    expect(second.left).toHaveLength(3);
  });

  it('an item with no change time in its note stays as news with a mark: it can be a change of a colleague', async () => {
    const none = await find([{ at: AFTER, id: 'id-card' }], '');
    const bad = await find([{ at: AFTER, id: 'id-card' }], 'last_modified: soon\n');
    const byPath = await find([{ at: AFTER, path: CARD }], '');
    const other = await find([{ at: AFTER, id: 'id-other' }], '');

    expect([none.marked, none.own, none.left.length]).toEqual([[CARD], 0, 4]);
    expect(bad.marked).toEqual([CARD]);
    expect(byPath.left).toHaveLength(3);
    expect([other.marked, other.left.length]).toEqual([[], 4]);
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
