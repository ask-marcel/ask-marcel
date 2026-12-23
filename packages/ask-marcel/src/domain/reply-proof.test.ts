import { describe, expect, it } from 'bun:test';
import type { Item, ItemKeys } from './items.ts';
import type { IndexedMessage } from './message-index.ts';
import { notesByConversation, replyProblem } from './reply-proof.ts';

const ASK_AT = '2026-12-08T02:00:00Z';
const THREAD = 'Mailbox/Offer/Offer.md';
const OTHER_THREAD = 'Mailbox/Other/Other.md';

const message = (key: string, utc: string, direction: IndexedMessage['direction'], note = THREAD): IndexedMessage => ({
  key,
  utc,
  direction,
  from: 'Sender One',
  subject: 'The offer',
  folder: 'Inbox',
  flag: '',
  categories: [],
  importance: 'normal',
  note,
  to: [],
  position: '1/1',
});

const ASK = message('<ask@example.test>', ASK_AT, 'received');
const SINCE = '2026-12-08T03:00:00.000Z';
const itemWith = (keys: ItemKeys): Item => ({
  id: 4,
  kind: 'action',
  state: 'open',
  title: 'Reply on the offer',
  due: null,
  who: null,
  keys,
  links: {},
  since: SINCE,
  updated: SINCE,
  closed: null,
  why: null,
});

const THREADS = [
  JSON.stringify({ thread_id: 't1', file: 'Offer/Offer.md', conversation_ids: ['CONV-1', 'CONV-1B'] }),
  JSON.stringify({ thread_id: 't2', file: 'Other/Other.md', conversation_ids: ['CONV-2'] }),
].join('\n');

const problem = (messages: ReadonlyArray<IndexedMessage>, keys: ItemKeys, sent?: string): string | undefined =>
  replyProblem(itemWith(keys), sent, { messages, notes: notesByConversation(THREADS) });

const NO_REPLY = (at: string): string =>
  `item 4: no sent mail in its thread after ${at}. A draft is no proof. For a mail sent after the last collect, run collect and changes again, then close the item`;
const NO_THREAD = 'item 4: the store has no mail thread for its keys. Give the id of the sent mail in sent, or close it by chat or other';
const NO_SENT = (at: string): string =>
  `item 4: sent names no sent mail after ${at}. A draft is no proof. For a mail sent after the last collect, run collect and changes again, then close the item`;

describe('the proof of a reply of the owner', () => {
  it('a sent mail after the ask in the thread of the item is a proof', () => {
    expect(problem([ASK, message('<reply@example.test>', '2026-12-08T02:30:00Z', 'sent')], { message: ASK.key })).toBeUndefined();
  });

  it('a draft, a received mail, or a sent mail of a different thread is no proof', () => {
    const others = [
      message('<draft@example.test>', '2026-12-08T02:30:00Z', 'draft'),
      message('<more@example.test>', '2026-12-08T02:31:00Z', 'received'),
      message('<else@example.test>', '2026-12-08T02:32:00Z', 'sent', OTHER_THREAD),
    ];

    expect(problem([ASK, ...others], { message: ASK.key })).toBe(NO_REPLY(ASK_AT));
  });

  it('a sent mail before the ask, or at the same time, is no proof', () => {
    const early = [message('<first@example.test>', '2026-12-08T01:00:00Z', 'sent'), message('<same@example.test>', ASK_AT, 'sent')];

    expect(problem([...early, ASK], { message: ASK.key })).toBe(NO_REPLY(ASK_AT));
  });

  it('an item with only a conversation finds its thread through each conversation id of it; the ask is the newest received mail before the item', () => {
    const later = message('<later@example.test>', '2026-12-08T05:00:00Z', 'received');
    const old = message('<old@example.test>', '2026-12-07T01:00:00Z', 'received');
    const atThree = message('<reply@example.test>', '2026-12-08T04:00:00Z', 'sent');
    const beforeAsk = message('<reply@example.test>', '2026-12-08T01:00:00Z', 'sent');

    for (const thread of ['CONV-1', 'CONV-1B']) expect([thread, problem([old, ASK, atThree, later], { thread })]).toEqual([thread, undefined]);
    expect(problem([old, beforeAsk, ASK, later], { thread: 'CONV-1' })).toBe(NO_REPLY(ASK_AT));
    expect(problem([ASK, old, message('<reply@example.test>', '2026-12-08T01:00:00Z', 'sent')], { thread: 'CONV-1' })).toBe(NO_REPLY(ASK_AT));
  });

  it('with no received mail before the item, the ask is the start of the item', () => {
    const before = message('<before@example.test>', '2026-12-08T02:59:00Z', 'sent');
    const after = message('<after@example.test>', '2026-12-08T03:01:00Z', 'sent');

    expect(problem([before], { thread: 'CONV-1' })).toBe(NO_REPLY(SINCE));
    expect(problem([before, after], { thread: 'CONV-1' })).toBeUndefined();
  });

  it('a message key that the store does not have falls back to the conversation', () => {
    const reply = message('<reply@example.test>', '2026-12-08T02:30:00Z', 'sent');

    expect(problem([ASK, reply], { message: '<gone@example.test>', thread: 'CONV-1' })).toBeUndefined();
    expect(problem([ASK, reply], { message: '<gone@example.test>' })).toBe(NO_THREAD);
  });

  it('sent names a sent mail of a different thread; a draft, an older mail or an unknown id is refused', () => {
    const answer = message('<new@example.test>', '2026-12-08T02:30:00Z', 'sent', OTHER_THREAD);
    const draft = message('<draft@example.test>', '2026-12-08T02:30:00Z', 'draft', OTHER_THREAD);
    const old = message('<old@example.test>', '2026-12-08T01:00:00Z', 'sent', OTHER_THREAD);
    const index = [ASK, answer, draft, old];

    expect(problem(index, { message: ASK.key }, answer.key)).toBeUndefined();
    for (const sent of [draft.key, old.key, '<unknown@example.test>']) expect([sent, problem(index, { message: ASK.key }, sent)]).toEqual([sent, NO_SENT(ASK_AT)]);
  });

  it('an item with no mail key needs sent, and a thread that the store does not have is refused', () => {
    const answer = message('<new@example.test>', '2026-12-08T03:30:00Z', 'sent');

    expect(problem([ASK, answer], { task: 'TASK-1' })).toBe(NO_THREAD);
    expect(problem([ASK, answer], { thread: 'CONV-9' })).toBe(NO_THREAD);
    expect(problem([ASK, answer], { task: 'TASK-1' }, answer.key)).toBeUndefined();
  });
});

describe('the threads of the store', () => {
  it('a line with no file or no list of conversations is ignored', () => {
    const text = [
      'not JSON',
      '',
      JSON.stringify({ file: 'A/A.md' }),
      JSON.stringify({ conversation_ids: ['CONV-1'] }),
      JSON.stringify({ file: 'B/B.md', conversation_ids: ['CONV-2'] }),
    ].join('\n');

    expect([...notesByConversation(text)]).toEqual([['CONV-2', 'Mailbox/B/B.md']]);
  });
});
