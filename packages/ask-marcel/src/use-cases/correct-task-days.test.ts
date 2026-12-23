import { describe, expect, it } from 'bun:test';
import type { Item } from '../domain/items.ts';
import { renderItemBook } from '../domain/items.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { Changes } from './changes.ts';
import { createChanges } from './changes.ts';

// The first update of ask-marcel-office-sync 0.3.0 gives each To Do task that was one day early its right day.
const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
const RUNS = `${STORE}/_runs`;
const RUN = '2026-12-23T07-55-01.000Z/changes.jsonl';
const AFTER = '2026-12-23T07:56:00.000Z';
const CURSOR = '2026-12-22T08:00:00.000Z';
const SNAPSHOT = 'state/messages-2026-12-22T07-55-00Z.jsonl';
const COLLECT = `${HOME}/collect.json`;
const ITEMS = `${HOME}/items.json`;
const DIGEST = `${HOME}/runs/2026-12-23T07-55-00Z/digest.md`;

const MADE = '2026-12-20T08:00:00.000Z';
const item = (fields: Partial<Item>): Item => ({
  id: 1,
  kind: 'task',
  state: 'open',
  title: 'Call Robin',
  due: '2026-12-23',
  who: null,
  keys: { task: 'task-1' },
  links: {},
  since: MADE,
  updated: MADE,
  closed: null,
  why: null,
  ...fields,
});
const row = (fields: Readonly<Record<string, unknown>> = {}): string =>
  `${JSON.stringify({
    source_kind: 'todo',
    key: 'task-1',
    kind: 'moved',
    what: [],
    path: 'To Do/Tasks/2026-12-24/Call Robin.md',
    previous_path: 'To Do/Tasks/2026-12-23/Call Robin.md',
    ...fields,
  })}\n`;

type Ran = { readonly result: Awaited<ReturnType<Changes>>; readonly items: string | undefined; readonly digest: string };

const run = async (items: ReadonlyArray<Item>, rows: string, seed: FilesFakeSeed = {}): Promise<Ran> => {
  const files = createFilesFake({
    ...seed,
    texts: {
      [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-12-23T07:55:00.000Z', endedAt: '2026-12-23T07:58:00.000Z', sources: [] }),
      [`${HOME}/state.json`]: JSON.stringify({ cursor: CURSOR, snapshot: SNAPSHOT }),
      [ITEMS]: renderItemBook({ nextId: 9, items }),
      [`${RUNS}/${RUN}`]: rows,
      ...seed.texts,
    },
  });
  const store = createStoreFake({
    indexes: { [`${HOME}/${SNAPSHOT}`]: [], [`${STORE}/Mailbox/_meta/messages.jsonl`]: [] },
    outputs: { [RUNS]: [{ path: RUN, modifiedAt: AFTER }] },
  });
  const places = { home: HOME, storeFolder: STORE, workspace: 'work', marker: `${HOME}/store-sync.json` };
  const result = await createChanges({ files, store, clock: createClockFake('2026-12-23T08:00:00.000Z', 0), logger: createLoggerFake(), ...places, plugins: [], accounted: [] })(
    COLLECT
  );
  return { result, items: files.written[ITEMS], digest: files.written[DIGEST] ?? '' };
};

describe('a due day that the store read one day early', () => {
  it('is corrected in the item of the same task; the item keeps its times, and the correction is not news', async () => {
    const other = item({ id: 2, title: 'Send the offer', keys: { task: 'task-2' } });

    const { result, items, digest } = await run([item({}), other], row());

    expect(items).toBe(renderItemBook({ nextId: 9, items: [item({ due: '2026-12-24' }), other] }));
    expect(result).toEqual({ ok: true, value: expect.objectContaining({ news: 0, owner: 0, nothingNew: false }) });
    expect(digest).toContain(
      '## Task days corrected\n\nThe store read these To Do days one day early. This is not news and not a change of the owner.\n\n- #1: 2026-12-23 is now 2026-12-24\n'
    );
    expect(digest).not.toContain('Nothing new.');
  });

  it('is corrected one time; when the run stopped before the plan, the next run still makes the plan and names the item', async () => {
    const { result, items, digest } = await run([item({ due: '2026-12-24' })], row());

    expect(items).toBeUndefined();
    expect(result).toEqual({ ok: true, value: expect.objectContaining({ nothingNew: false }) });
    expect(digest).toContain('- #1: 2026-12-23 is now 2026-12-24\n');
  });

  it('stays when somebody changed the item after it was made: the owner can have set that day, and the digest asks to check it', async () => {
    const { items, digest, result } = await run([item({ updated: '2026-12-21T08:00:00.000Z' })], row());

    expect(items).toBeUndefined();
    expect(digest).toContain(
      '- #1 stays on 2026-12-23, and To Do says 2026-12-24. Somebody changed this item after it was made. Correct it with `items`, unless the owner set the day.'
    );
    expect(result).toEqual({ ok: true, value: expect.objectContaining({ nothingNew: false }) });
  });

  it.each([
    ['the item has another day: somebody set it', item({ due: '2026-12-30' }), row()],
    ['somebody gave the item the right day', item({ due: '2026-12-24', updated: '2026-12-21T08:00:00.000Z' }), row()],
    ['the item has no day', item({ due: null }), row()],
    ['the item is closed', item({ state: 'done' }), row()],
    ['the item comes from no task', item({ keys: { thread: 'task-1' } }), row()],
    ['the day changed in To Do', item({}), row({ kind: 'updated', what: ['due'] })],
    ['the row does not say what changed in an updated task', item({}), row({ kind: 'updated' })],
    ['the task moved to another bucket', item({}), row({ what: ['bucket'] })],
    ['the row is of another source', item({}), row({ source_kind: 'planner' })],
    ['the note moved by more than one day', item({}), row({ path: 'To Do/Tasks/2026-12-25/Call Robin.md' })],
    ['the note only got another name', item({}), row({ path: 'To Do/Tasks/2026-12-23/Call Robin (2).md' })],
    ['the task lost its day', item({}), row({ path: 'To Do/Tasks/undated/Call Robin.md' })],
    ['the row names no earlier note', item({}), row({ previous_path: null })],
    ['the row is cut', item({}), row().slice(0, 60)],
  ])('no item changes when %s', async (_, one, rows) => {
    const { result, items, digest } = await run([one], rows);

    expect(items).toBeUndefined();
    expect(result.ok).toBe(true);
    expect(digest).not.toContain('Task days');
  });

  it('is corrected in an item that waits with no answer: a later mail can open it again', async () => {
    const { items } = await run([item({ state: 'no-answer', closed: MADE })], row());

    expect(items).toBe(renderItemBook({ nextId: 9, items: [item({ state: 'no-answer', closed: MADE, due: '2026-12-24' })] }));
  });

  it('is read over the end of a month and of a year', async () => {
    const rows = row({ previous_path: 'To Do/Tasks/2026-12-31/Call Robin.md', path: 'To Do/Tasks/2027-01-01/Call Robin.md' });

    const { items } = await run([item({ due: '2026-12-31' })], rows);

    expect(items).toBe(renderItemBook({ nextId: 9, items: [item({ due: '2027-01-01' })] }));
  });

  it('reads no item file when no task moved, and leaves the items when a change file cannot be read', async () => {
    const nothingMoved = await run([], '', { failReadAt: [ITEMS] });
    const { result, items } = await run([item({})], row(), { failReadAt: [`${RUNS}/${RUN}`] });

    expect(nothingMoved.result.ok).toBe(true);
    expect(result.ok).toBe(true);
    expect(items).toBeUndefined();
  });

  it('stops when the item file cannot be read or written, so that the next run corrects the day', async () => {
    const unread = await run([item({})], row(), { failReadAt: [ITEMS] });
    const unwritten = await run([item({})], row(), { failWriteAt: [ITEMS] });

    expect(unread.result).toEqual({ ok: false, error: { step: 'items', cause: 'read-failed', message: `cannot read ${ITEMS}` } });
    expect(unwritten.result).toEqual({
      ok: false,
      error: { step: 'items', cause: 'write-failed', message: `cannot write ${ITEMS}` },
    });
  });
});
