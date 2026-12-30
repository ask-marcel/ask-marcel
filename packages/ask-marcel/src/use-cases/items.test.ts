import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { LoggerFake } from '../test-helpers/logger-fake.ts';
import type { IndexedMessage } from '../domain/message-index.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createItems } from './items.ts';

const NOW = '2026-12-08T02:00:00.000Z';
const HOME = 'work/.marcel';
const BOOK = `${HOME}/items.json`;
const INPUT = 'work/.marcel/runs/2026-12-08T01-55-00Z/items-input.json';
const STORE = `${HOME}/store`;
const INDEX = `${STORE}/Mailbox/_meta/messages.jsonl`;
const THREADS = `${STORE}/Mailbox/_meta/threads.jsonl`;

type Ran = { readonly result: unknown; readonly files: FilesFake; readonly logger: LoggerFake };

// With no messages, the store has no message index.
const apply = async (operations: ReadonlyArray<unknown> | string, seed: FilesFakeSeed = {}, messages?: ReadonlyArray<IndexedMessage>): Promise<Ran> => {
  const input = typeof operations === 'string' ? operations : JSON.stringify({ operations });
  const files = createFilesFake({ ...seed, texts: { [INPUT]: input, ...seed.texts } });
  const logger = createLoggerFake();
  const store = createStoreFake(messages === undefined ? {} : { indexes: { [INDEX]: messages } });
  const result = await createItems({ files, store, clock: createClockFake(NOW, 0), logger, home: HOME, storeFolder: STORE }).apply(INPUT);
  return { result, files, logger };
};

const bookOf = (files: FilesFake): { readonly nextId: number; readonly items: ReadonlyArray<Record<string, unknown>> } => JSON.parse(files.written[BOOK] ?? '{}');

const item = (id: number, fields: Record<string, unknown> = {}): Record<string, unknown> => ({
  id,
  kind: 'action',
  state: 'open',
  title: `Item ${id}`,
  due: null,
  who: null,
  keys: {},
  links: {},
  since: '2026-12-07T02:00:00.000Z',
  updated: '2026-12-07T02:00:00.000Z',
  closed: null,
  why: null,
  ...fields,
});
const seeded = (nextId: number, items: ReadonlyArray<Record<string, unknown>>): FilesFakeSeed => ({ texts: { [BOOK]: JSON.stringify({ nextId, items }) } });

describe('the items of the plan', () => {
  it('adds each item with the next number and the defaults, and writes the item file', async () => {
    const { result, files, logger } = await apply([
      { op: 'add', kind: 'action', title: 'Reply on the offer', due: '2026-12-09', keys: { thread: 'CONV-1' }, links: { draft: 'https://example.test/draft/1' } },
      { op: 'add', kind: 'waiting', title: 'The signed contract', who: 'Sender One', due: '2026-12-11', keys: { message: '<m1@example.test>' } },
    ]);

    expect(result).toEqual({
      ok: true,
      value: {
        file: BOOK,
        changes: [
          { op: 'add', id: 1, result: 'created' },
          { op: 'add', id: 2, result: 'created' },
        ],
        open: 2,
      },
    });
    expect(bookOf(files)).toEqual({
      nextId: 3,
      items: [
        item(1, { title: 'Reply on the offer', due: '2026-12-09', keys: { thread: 'CONV-1' }, links: { draft: 'https://example.test/draft/1' }, since: NOW, updated: NOW }),
        item(2, { kind: 'waiting', title: 'The signed contract', who: 'Sender One', due: '2026-12-11', keys: { message: '<m1@example.test>' }, since: NOW, updated: NOW }),
      ],
    });
    expect(logger.calls).toEqual([{ level: 'info', event: 'items.changed', meta: { created: 2, updated: 0, reopened: 0, closed: 0, open: 2 } }]);
  });

  it('an add with the same kind and the same thread, task or event as an open item updates that item: no duplicate after a refresh', async () => {
    const book = seeded(5, [
      item(1, { keys: { thread: 'CONV-1' } }),
      item(2, { kind: 'task', keys: { task: 'TASK-1' } }),
      item(3, { kind: 'action', keys: { event: 'EVENT-1' } }),
      item(4, { kind: 'action', keys: { thread: 'CONV-4' }, state: 'done', closed: '2026-12-07T05:00:00.000Z' }),
    ]);

    const { result, files } = await apply(
      [
        { op: 'add', kind: 'action', title: 'Reply on the offer, with the price', due: '2026-12-10', keys: { thread: 'CONV-1' } },
        { op: 'add', kind: 'task', title: 'The task again', keys: { task: 'TASK-1' } },
        { op: 'add', kind: 'action', title: 'Prep of the review', keys: { event: 'EVENT-1' } },
        { op: 'add', kind: 'decision', title: 'Approve the offer?', keys: { thread: 'CONV-1' } },
        { op: 'add', kind: 'action', title: 'A new ask in a closed thread', keys: { thread: 'CONV-4' } },
      ],
      book
    );

    expect(result).toMatchObject({
      ok: true,
      value: {
        changes: [
          { op: 'add', id: 1, result: 'updated' },
          { op: 'add', id: 2, result: 'updated' },
          { op: 'add', id: 3, result: 'updated' },
          { op: 'add', id: 5, result: 'created' },
          { op: 'add', id: 6, result: 'created' },
        ],
        open: 5,
      },
    });
    const written = bookOf(files);
    expect(written.nextId).toBe(7);
    expect(written.items[0]).toEqual(item(1, { title: 'Reply on the offer, with the price', due: '2026-12-10', keys: { thread: 'CONV-1' }, updated: NOW }));
    expect(written.items.map((one) => [one['id'], one['kind'], one['state']])).toEqual([
      [1, 'action', 'open'],
      [2, 'task', 'open'],
      [3, 'action', 'open'],
      [4, 'action', 'done'],
      [5, 'decision', 'open'],
      [6, 'action', 'open'],
    ]);
  });

  it('a no-answer item opens again when an add names its thread: a newer mail came', async () => {
    const book = seeded(2, [item(1, { state: 'no-answer', closed: '2026-12-07T05:00:00.000Z', why: 'the draft was deleted', keys: { thread: 'CONV-1' } })]);

    const { result, files } = await apply([{ op: 'add', kind: 'action', title: 'A newer mail asks again', keys: { thread: 'CONV-1' }, why: 'a newer mail on 2026-12-08' }], book);

    expect(result).toMatchObject({ ok: true, value: { changes: [{ op: 'add', id: 1, result: 'reopened' }], open: 1 } });
    expect(bookOf(files).items[0]).toEqual(
      item(1, { title: 'A newer mail asks again', keys: { thread: 'CONV-1' }, state: 'open', closed: null, why: 'a newer mail on 2026-12-08', updated: NOW })
    );
  });

  it('update changes only the fields that it names, and close sets the state, the time and the reason', async () => {
    const book = seeded(4, [item(1), item(2), item(3)]);

    const { result, files } = await apply(
      [
        { op: 'update', id: 1, due: '2026-12-12', who: 'Sender Two', links: { context: '.marcel/context/abc.md' } },
        { op: 'close', id: 2, state: 'done', by: 'chat', why: 'posted at 09:12' },
        { op: 'close', id: 3, state: 'dropped', why: 'the owner said no' },
      ],
      book
    );

    expect(result).toMatchObject({
      ok: true,
      value: {
        changes: [
          { op: 'update', id: 1, result: 'updated' },
          { op: 'close', id: 2, result: 'closed' },
          { op: 'close', id: 3, result: 'closed' },
        ],
        open: 1,
      },
    });
    expect(bookOf(files).items).toEqual([
      item(1, { due: '2026-12-12', who: 'Sender Two', links: { context: '.marcel/context/abc.md' }, updated: NOW }),
      item(2, { state: 'done', closed: NOW, why: 'posted at 09:12', updated: NOW }),
      item(3, { state: 'dropped', closed: NOW, why: 'the owner said no', updated: NOW }),
    ]);
  });

  it('an add can keep the number of the last plan: the next free number comes after it', async () => {
    const { result, files } = await apply([
      { op: 'add', id: 12, kind: 'task', title: 'From the last plan' },
      { op: 'add', kind: 'task', title: 'A new task' },
    ]);

    expect(result).toMatchObject({
      ok: true,
      value: {
        changes: [
          { op: 'add', id: 12, result: 'created' },
          { op: 'add', id: 13, result: 'created' },
        ],
      },
    });
    expect(bookOf(files).nextId).toBe(14);
  });

  it('one bad operation refuses the whole file, and the item file does not change', async () => {
    const book = seeded(2, [item(1)]);
    const cases: ReadonlyArray<readonly [unknown, string]> = [
      [{ op: 'add', kind: 'idea', title: 'x' }, 'operation 2: kind must be action, decision, task or waiting'],
      [{ op: 'add', kind: 'task', title: '' }, 'operation 2: title must be a text'],
      [{ op: 'add', kind: 'task', title: 'x', due: '2026-12-32' }, 'operation 2: due must be a day YYYY-MM-DD'],
      [{ op: 'add', kind: 'task', title: 'x', keys: { thread: 7 } }, 'operation 2: keys.thread must be a text'],
      [{ op: 'add', kind: 'task', title: 'x', keys: { mailbox: 'x' } }, 'operation 2: keys can hold thread, message, draft, task, event, chat, chatMessage and recording'],
      [{ op: 'add', kind: 'task', title: 'x', links: { web: 'x' } }, 'operation 2: links can hold draft and context'],
      [{ op: 'add', id: 1, kind: 'task', title: 'x' }, 'operation 2: id 1 is in use: update it'],
      [{ op: 'add', id: 0, kind: 'task', title: 'x' }, 'operation 2: id must be a whole number from 1'],
      [{ op: 'update', id: 9, title: 'x' }, 'operation 2: no item 9'],
      [{ op: 'close', id: 1, state: 'open' }, 'operation 2: state must be done, no-answer or dropped'],
      [{ op: 'remove', id: 1 }, 'operation 2: op must be add, update or close'],
    ];
    for (const [bad, message] of cases) {
      const { result, files } = await apply([{ op: 'add', kind: 'task', title: 'Good' }, bad], book);

      expect(result).toEqual({ ok: false, error: { step: 'items', cause: 'invalid-operation', message } });
      expect(files.written).toEqual({});
    }
  });

  it('a close with a kind, or an update with a field that no item has, refuses the whole file: nothing says updated when nothing changed', async () => {
    const good = { op: 'update', id: 1, title: 'New title' };

    for (const bad of [
      { op: 'close', id: 1, state: 'dropped', kind: 'decision' },
      { op: 'update', id: 1, colour: 'red' },
    ]) {
      const { result, files } = await apply([good, bad], seeded(2, [item(1)]));

      expect(result).toMatchObject({ ok: false, error: { step: 'items', cause: 'invalid-operation', message: expect.stringMatching(/^operation 2: no field "(kind|colour)"/) } });
      expect(files.written[BOOK]).toBeUndefined();
    }
  });

  it('an input with no list of operations, an input or an item file that cannot be read stops the command', async () => {
    const noList = await apply('{"items": []}');
    const notJson = await apply('not json');
    const noInput = await apply([], { failReadAt: [INPUT] });
    const badBook = await apply([{ op: 'add', kind: 'task', title: 'x' }], { texts: { [BOOK]: '{"nextId": "one"}' } });

    expect(noList.result).toEqual({ ok: false, error: { step: 'items', cause: 'invalid-operation', message: 'the input has no list of operations' } });
    expect(notJson.result).toEqual({ ok: false, error: { step: 'items', cause: 'invalid-operation', message: 'the input has no list of operations' } });
    expect(noInput.result).toEqual({ ok: false, error: { step: 'items', cause: 'read-failed', message: `cannot read ${INPUT}` } });
    expect(badBook.result).toEqual({ ok: false, error: { step: 'items', cause: 'invalid-items', message: `cannot read the items in ${BOOK}: nextId must be a whole number` } });
    expect(badBook.files.written).toEqual({});
  });

  it('the log counts each result; an item file that cannot be read or written stops the command', async () => {
    const counted = await apply(
      [
        { op: 'add', kind: 'action', title: 'Again', keys: { thread: 'CONV-1' } },
        { op: 'add', kind: 'action', title: 'Back', keys: { thread: 'CONV-2' } },
        { op: 'close', id: 3, state: 'done', by: 'other', why: 'the task is closed' },
        { op: 'add', kind: 'task', title: 'New' },
      ],
      seeded(4, [item(1, { keys: { thread: 'CONV-1' } }), item(2, { state: 'no-answer', keys: { thread: 'CONV-2' } }), item(3)])
    );
    const unreadable = await apply([{ op: 'add', kind: 'task', title: 'x' }], { failReadAt: [BOOK] });
    const unwritable = await apply([{ op: 'add', kind: 'task', title: 'x' }], { failWriteAt: [BOOK] });
    const badOpen = createItems({
      files: createFilesFake({ texts: { [BOOK]: '{"nextId": 0}' } }),
      store: createStoreFake(),
      clock: createClockFake(NOW, 0),
      logger: createLoggerFake(),
      home: HOME,
      storeFolder: STORE,
    });

    expect(counted.logger.calls).toEqual([{ level: 'info', event: 'items.changed', meta: { created: 1, updated: 1, reopened: 1, closed: 1, open: 3 } }]);
    expect(unreadable.result).toEqual({ ok: false, error: { step: 'items', cause: 'read-failed', message: `cannot read ${BOOK}` } });
    expect(unwritable.result).toEqual({ ok: false, error: { step: 'items', cause: 'write-failed', message: `cannot write ${BOOK}` } });
    expect(await badOpen.open()).toMatchObject({ ok: false, error: { step: 'items', cause: 'invalid-items' } });
  });

  it('the open items: each open item by number, and none with no item file', async () => {
    const files = createFilesFake(seeded(4, [item(3), item(1, { state: 'done' }), item(2, { kind: 'waiting' })]));
    const rest = { store: createStoreFake(), clock: createClockFake(NOW, 0), logger: createLoggerFake(), home: HOME, storeFolder: STORE };
    const items = createItems({ files, ...rest });
    const empty = createItems({ files: createFilesFake(), ...rest });

    expect((await items.open()) as unknown).toEqual({ ok: true, value: { file: BOOK, items: [item(2, { kind: 'waiting' }), item(3)] } });
    expect(await empty.open()).toEqual({ ok: true, value: { file: BOOK, items: [] } });
  });
});

const message = (key: string, utc: string, direction: IndexedMessage['direction']): IndexedMessage => ({
  key,
  utc,
  direction,
  from: 'Sender One',
  subject: 'The offer',
  folder: 'Inbox',
  flag: '',
  categories: [],
  importance: 'normal',
  note: 'Mailbox/Offer/Offer.md',
  to: [],
  position: '1/2',
});

describe('a close that says that the owner replied by mail', () => {
  const ask = message('<ask@example.test>', '2026-12-07T01:00:00Z', 'received');
  const threads = JSON.stringify({ file: 'Offer/Offer.md', conversation_ids: ['CONV-1'] });
  const book = { texts: { ...seeded(2, [item(1, { keys: { thread: 'CONV-1' } })]).texts, [THREADS]: threads } };
  const close = [
    { op: 'add', kind: 'task', title: 'Good' },
    { op: 'close', id: 1, state: 'done', by: 'mail', why: 'sent at 09:12' },
  ];

  it('refuses the whole file when the reply is still a draft, and the item stays open', async () => {
    const { result, files } = await apply(close, book, [ask, message('<reply@example.test>', '2026-12-07T01:12:00Z', 'draft')]);

    expect(result).toMatchObject({ ok: false, error: { step: 'items', cause: 'invalid-operation' } });
    expect(result).toMatchObject({ error: { message: expect.stringContaining('operation 2: item 1: no sent mail in its thread after 2026-12-07T01:00:00Z') } });
    expect(files.written).toEqual({});
  });

  it('closes the item when the index has the sent reply', async () => {
    const { result, files } = await apply(close, book, [ask, message('<reply@example.test>', '2026-12-07T01:12:00Z', 'sent')]);

    expect(result).toMatchObject({ ok: true, value: { changes: [{ id: 2 }, { op: 'close', id: 1, result: 'closed' }] } });
    expect(bookOf(files).items[0]).toMatchObject({ state: 'done', closed: NOW, why: 'sent at 09:12' });
  });

  it('refuses the file when the message index or the thread list cannot be read; a file with no such close does not need them', async () => {
    const noIndex = await apply(close, book);
    const noThreads = await apply(close, { ...book, failReadAt: [THREADS] }, [ask]);
    const other = await apply([{ op: 'close', id: 1, state: 'done', by: 'other', why: 'the task is closed' }], { ...book, failReadAt: [THREADS] });

    expect(noIndex.result).toEqual({ ok: false, error: { step: 'items', cause: 'not-found', message: `cannot prove a reply by mail: no such path: ${INDEX}` } });
    expect(noThreads.result).toEqual({ ok: false, error: { step: 'items', cause: 'read-failed', message: `cannot prove a reply by mail: cannot read ${THREADS}` } });
    expect([noIndex.files.written, noThreads.files.written]).toEqual([{}, {}]);
    expect(other.result).toMatchObject({ ok: true });
  });
});
