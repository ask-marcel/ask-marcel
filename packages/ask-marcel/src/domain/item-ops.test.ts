import { describe, expect, it } from 'bun:test';
import type { ItemOperation } from './item-ops.ts';
import { applyOperations, parseOperations } from './item-ops.ts';
import type { Item } from './items.ts';
import { EMPTY_BOOK } from './items.ts';
import type { IndexedMessage } from './message-index.ts';

const NOW = '2026-12-08T02:00:00.000Z';

const refusal = (operation: unknown): unknown => {
  const parsed = parseOperations(JSON.stringify({ operations: [{ op: 'add', kind: 'task', title: 'First' }, operation] }));
  return parsed.ok ? 'accepted' : parsed.error.message;
};

const item = (id: number, fields: Partial<Item> = {}): Item => ({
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

const applied = (items: ReadonlyArray<Item>, operations: ReadonlyArray<ItemOperation>, nextId = items.length + 1): unknown => applyOperations({ nextId, items }, operations, NOW);

describe('the operations file of the agent', () => {
  it('reads each kind of operation with only the fields that it gives', () => {
    const operations = [
      {
        op: 'add',
        kind: 'waiting',
        title: 'The contract',
        due: '2026-12-11',
        who: 'Sender One',
        why: 'signed copy',
        keys: { message: '<m1@example.test>' },
        links: { context: 'c.md' },
      },
      { op: 'add', kind: 'action', title: 'Old row', id: 7 },
      { op: 'update', id: 3, due: null, who: null },
      { op: 'update', id: 3 },
      { op: 'close', id: 4, state: 'no-answer' },
      { op: 'close', id: 5, state: 'dropped', why: 'not needed' },
      { op: 'close', id: 6, state: 'done', by: 'mail' },
      { op: 'close', id: 7, state: 'done', by: 'mail', sent: '<m2@example.test>', why: 'sent at 09:12' },
      { op: 'close', id: 8, state: 'done', by: 'chat', why: 'posted at 14:05' },
      { op: 'close', id: 9, state: 'done', by: 'other', why: 'the task is closed' },
    ];

    expect(parseOperations(JSON.stringify({ operations })) as unknown).toEqual({
      ok: true,
      value: [
        operations[0],
        { op: 'add', kind: 'action', title: 'Old row', id: 7 },
        { op: 'update', id: 3, due: null, who: null },
        { op: 'update', id: 3 },
        { op: 'close', id: 4, state: 'no-answer' },
        { op: 'close', id: 5, state: 'dropped', why: 'not needed' },
        { op: 'close', id: 6, state: 'done', by: 'mail' },
        { op: 'close', id: 7, state: 'done', by: 'mail', sent: '<m2@example.test>', why: 'sent at 09:12' },
        { op: 'close', id: 8, state: 'done', by: 'chat', why: 'posted at 14:05' },
        { op: 'close', id: 9, state: 'done', by: 'other', why: 'the task is closed' },
      ],
    });
  });

  it('one bad operation refuses the file and names its place and its rule', () => {
    const cases: ReadonlyArray<readonly [unknown, string]> = [
      ['an operation', 'op must be add, update or close'],
      [null, 'op must be add, update or close'],
      [{ op: 3 }, 'op must be add, update or close'],
      [{ op: 'toString' }, 'op must be add, update or close'],
      [{ op: 'add', kind: 3, title: 'x' }, 'kind must be action, decision, task or waiting'],
      [{ op: 'add', kind: 'idea', title: 'x' }, 'kind must be action, decision, task or waiting'],
      [{ op: 'add', kind: 'task' }, 'title must be a text'],
      [{ op: 'add', kind: 'task', title: '  ' }, 'title must be a text'],
      [{ op: 'add', kind: 'task', title: 'x', id: 0 }, 'id must be a whole number from 1'],
      [{ op: 'add', kind: 'task', title: 'x', due: '2026-13-40' }, 'due must be a day YYYY-MM-DD'],
      [{ op: 'add', kind: 'task', title: 'x', due: 20_261_208 }, 'due must be a day YYYY-MM-DD'],
      [{ op: 'add', kind: 'task', title: 'x', who: 3 }, 'who must be a text'],
      [{ op: 'add', kind: 'task', title: 'x', why: null }, 'why must be a text'],
      [{ op: 'add', kind: 'task', title: 'x', keys: null }, 'keys must be an object'],
      [{ op: 'add', kind: 'task', title: 'x', keys: 'CONV-1' }, 'keys must be an object'],
      [{ op: 'add', kind: 'task', title: 'x', keys: ['CONV-1'] }, 'keys must be an object'],
      [{ op: 'add', kind: 'task', title: 'x', keys: { folder: 'x' } }, 'keys can hold thread, message, draft, task, event, chat, chatMessage and recording'],
      [{ op: 'add', kind: 'task', title: 'x', keys: { thread: ' ' } }, 'keys.thread must be a text'],
      [{ op: 'add', kind: 'task', title: 'x', links: { web: 'x' } }, 'links can hold draft and context'],
      [{ op: 'update', id: 1.5 }, 'id must be a whole number from 1'],
      [{ op: 'update', id: '1' }, 'id must be a whole number from 1'],
      [{ op: 'update', id: 1, title: 3 }, 'title must be a text'],
      [{ op: 'close', id: -1, state: 'done' }, 'id must be a whole number from 1'],
      [{ op: 'close', id: 1, state: 'closed' }, 'state must be done, no-answer or dropped'],
      [{ op: 'close', id: 1, state: 3 }, 'state must be done, no-answer or dropped'],
      [{ op: 'close', id: 1, state: 'done', why: 3 }, 'why must be a text'],
      [{ op: 'close', id: 1, state: 'done', why: 'the reply is sent' }, 'done needs by: mail, chat or other'],
      [{ op: 'close', id: 1, state: 'done', by: 'phone', why: 'x' }, 'done needs by: mail, chat or other'],
      [{ op: 'close', id: 1, state: 'done', by: 'chat' }, 'done by chat needs why'],
      [{ op: 'close', id: 1, state: 'done', by: 'other', why: ' ' }, 'done by other needs why'],
      [{ op: 'close', id: 1, state: 'done', by: 'mail', sent: 3 }, 'sent must be a text'],
      [{ op: 'close', id: 1, state: 'done', by: 'mail', sent: ' ' }, 'sent must be a text'],
      [{ op: 'close', id: 1, state: 'done', by: 'chat', why: 'x', sent: '<m2@example.test>' }, 'sent is only for by mail'],
      [{ op: 'close', id: 1, state: 'dropped', sent: '<m2@example.test>' }, 'sent is only for by mail'],
    ];
    for (const [operation, rule] of cases) expect([operation, refusal(operation)]).toEqual([operation, `operation 2: ${rule}`]);
    expect(parseOperations('{"operations": {}}')).toEqual({ ok: false, error: { message: 'the input has no list of operations' } });
  });

  it('refuses a field that the operation does not have, with its name and what the operation can hold', () => {
    const canAdd = 'add can hold id, kind, title, due, who, keys, links and why';
    const canUpdate = 'update can hold id, title, due, who, keys, links and why';
    const canClose = 'close can hold id, state, by, sent and why';
    const kindStays = 'The kind of an item cannot change: close the item with the state dropped and a why, and add a new one with the kind that you want and the same keys';
    const refused: ReadonlyArray<readonly [unknown, string]> = [
      [{ op: 'update', id: 1, colour: 'red' }, `no field "colour": ${canUpdate}`],
      [{ op: 'update', id: 1, title: 'x', note: 'y', colour: null }, `no field "note", "colour": ${canUpdate}`],
      [{ op: 'update', id: 1, kind: 'decision' }, `no field "kind": ${canUpdate}. ${kindStays}`],
      [{ op: 'update', id: 1, state: 'done' }, `no field "state": ${canUpdate}. Only close changes the state`],
      [{ op: 'add', kind: 'task', title: 'x', state: 'open' }, `no field "state": ${canAdd}. Only close changes the state`],
      [{ op: 'add', kind: 'task', title: 'x', thread: 'CONV-1' }, `no field "thread": ${canAdd}`],
      [{ op: 'close', id: 1, state: 'dropped', title: 'x' }, `no field "title": ${canClose}`],
      [{ op: 'close', id: 1, state: 'dropped', kind: 'task' }, `no field "kind": ${canClose}. ${kindStays}`],
    ];

    for (const [operation, message] of refused) expect(refusal(operation)).toBe(`operation 2: ${message}`);
  });
});

const message = (key: string, utc: string, direction: IndexedMessage['direction']): IndexedMessage => ({
  key,
  utc,
  direction,
  note: 'Mailbox/Offer/Offer.md',
  from: 'Sender One',
  subject: 'The offer',
  folder: 'Inbox',
  flag: '',
  position: '1/2',
  categories: [],
  importance: 'normal',
  to: [],
});

describe('applying the operations to the item file', () => {
  it('an add with a key of an open item of the same kind changes that item; an add of another kind, or for a closed item, is new', () => {
    const items = [
      item(1, { keys: { thread: 'CONV-1' } }),
      item(2, { kind: 'waiting', keys: { thread: 'CONV-2' } }),
      item(3, { state: 'done', keys: { thread: 'CONV-3' } }),
      item(4, { state: 'no-answer', closed: NOW, keys: { thread: 'CONV-4' } }),
    ];
    const result = applied(items, [
      { op: 'add', kind: 'action', title: 'New title', keys: { thread: 'CONV-1', message: '<m@example.test>' } },
      { op: 'add', kind: 'action', title: 'Other kind', keys: { thread: 'CONV-2' } },
      { op: 'add', kind: 'action', title: 'After done', keys: { thread: 'CONV-3' } },
      { op: 'add', kind: 'action', title: 'Answered at last', keys: { thread: 'CONV-4' } },
      { op: 'add', kind: 'action', title: 'No key' },
    ]);

    expect(result).toMatchObject({
      ok: true,
      value: {
        book: { nextId: 8 },
        changes: [
          { op: 'add', id: 1, result: 'updated' },
          { op: 'add', id: 5, result: 'created' },
          { op: 'add', id: 6, result: 'created' },
          { op: 'add', id: 4, result: 'reopened' },
          { op: 'add', id: 7, result: 'created' },
        ],
      },
    });
    const book = (result as { value: { book: { items: ReadonlyArray<Item> } } }).value.book;
    expect(book.items[0]).toEqual({ ...items[0], title: 'New title', keys: { thread: 'CONV-1', message: '<m@example.test>' }, updated: NOW });
    expect(book.items[3]).toEqual({ ...items[3], title: 'Answered at last', state: 'open', closed: null, updated: NOW });
    expect(book.items[1]).toEqual(items[1]);
  });

  it('the same chat message names the same item; one chat or one recording can give more than one item', () => {
    const keys = { chat: '19:a@thread.v2', chatMessage: '1796900000001', recording: 'REC-1' };
    const add = (title: string, some: Item['keys']): ItemOperation => ({ op: 'add', kind: 'waiting', title, keys: some });
    const result = applied(
      [item(1, { kind: 'waiting', keys })],
      [
        add('The same ask', { chatMessage: keys.chatMessage }),
        add('A second ask in the chat', { chat: keys.chat, chatMessage: '1796900000002' }),
        add('An ask with no message id', { chat: keys.chat }),
        add('A second action of the recording', { recording: keys.recording }),
      ]
    );

    expect(result).toMatchObject({
      ok: true,
      value: {
        changes: [
          { op: 'add', id: 1, result: 'updated' },
          { op: 'add', id: 2, result: 'created' },
          { op: 'add', id: 3, result: 'created' },
          { op: 'add', id: 4, result: 'created' },
        ],
      },
    });
    expect((result as { value: { book: { items: ReadonlyArray<Item> } } }).value.book.items[0]).toMatchObject({ title: 'The same ask', keys });
  });

  it('an add with an old id keeps the id; an id in use is refused; an update and a close change only their item', () => {
    const items = [item(1), item(2)];

    expect(applied(items, [{ op: 'add', kind: 'task', title: 'Old', id: 9 }], 3)).toMatchObject({
      ok: true,
      value: { book: { nextId: 10 }, changes: [{ id: 9, result: 'created' }] },
    });
    expect(applied(items, [{ op: 'add', kind: 'task', title: 'Old', id: 3 }], 5)).toMatchObject({
      ok: true,
      value: { book: { nextId: 5 }, changes: [{ id: 3, result: 'created' }] },
    });
    expect(applied(items, [{ op: 'add', kind: 'task', title: 'Old', id: 2 }])).toEqual({ ok: false, error: { message: 'operation 1: id 2 is in use: update it' } });
    expect(applied(items, [{ op: 'update', id: 3, title: 'x' }])).toEqual({ ok: false, error: { message: 'operation 1: no item 3' } });

    const changed = applied(items, [
      { op: 'update', id: 2, due: '2026-12-10', who: 'Sender Two', why: 'asked', links: { draft: 'd' } },
      { op: 'close', id: 1, state: 'done', by: 'other', why: 'the task is closed' },
    ]) as { value: { book: { items: ReadonlyArray<Item> } } };
    expect(changed.value.book.items).toEqual([
      { ...items[0], state: 'done', closed: NOW, updated: NOW, why: 'the task is closed' },
      { ...items[1], due: '2026-12-10', who: 'Sender Two', why: 'asked', links: { draft: 'd' }, updated: NOW },
    ]);
    const why = applied(items, [{ op: 'close', id: 1, state: 'dropped', why: 'not needed' }]) as { value: { book: { items: ReadonlyArray<Item> } } };
    expect(why.value.book.items[0]).toMatchObject({ state: 'dropped', why: 'not needed' });
    expect(applyOperations(EMPTY_BOOK, [], NOW)).toEqual({ ok: true, value: { book: EMPTY_BOOK, changes: [] } });
  });

  it('a close by mail needs a sent mail in the index, and with no index it is refused; the other closes need no index', () => {
    const ask = message('<m1@example.test>', '2026-12-07T01:00:00Z', 'received');
    const reply = message('<m2@example.test>', '2026-12-07T01:30:00Z', 'sent');
    const book = { nextId: 3, items: [item(1, { keys: { message: ask.key } }), item(2)] };
    const close: ItemOperation = { op: 'close', id: 1, state: 'done', by: 'mail' };
    const mail = { messages: [ask, reply], notes: new Map<string, string>() };

    expect(applyOperations(book, [close], NOW, mail)).toMatchObject({ ok: true, value: { changes: [{ op: 'close', id: 1, result: 'closed' }] } });
    expect(applyOperations(book, [close, { ...close, id: 2, sent: '<m3@example.test>' }], NOW, mail)).toMatchObject({
      ok: false,
      error: { message: expect.stringContaining('operation 2: item 2: sent names no sent mail') },
    });
    expect(applyOperations(book, [close], NOW)).toEqual({ ok: false, error: { message: 'operation 1: item 1: the message index of the store was not read' } });
    for (const other of [
      { op: 'close', id: 2, state: 'done', by: 'chat', why: 'posted' },
      { op: 'close', id: 2, state: 'dropped' },
    ] as ReadonlyArray<ItemOperation>)
      expect(applyOperations(book, [other], NOW).ok).toBe(true);
  });
});
