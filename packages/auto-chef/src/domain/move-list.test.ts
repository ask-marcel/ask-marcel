import { describe, expect, it } from 'bun:test';
import type { CleanUp, MoveChoice } from './clean-up.ts';
import type { IndexedMessage } from './message-index.ts';
import { moveListOf, moveListText } from './move-list.ts';

const AT = '2026-12-08T02:00:00.000Z';
const THREAD = 'Mailbox/offer.md';

const message = (key: string, fields: Partial<IndexedMessage> = {}): IndexedMessage => ({
  key,
  messageId: `AAMk-${key}`,
  utc: '2026-12-07T08:00:00Z',
  direction: 'received',
  from: 'Sender One',
  subject: 'The offer',
  folder: 'Inbox',
  flag: '',
  categories: [],
  importance: 'normal',
  note: THREAD,
  to: [],
  position: '1/1',
  ...fields,
});

const toArchive: MoveChoice = { thread: THREAD, folder: 'Archive 2026', rule: null, summary: 'The offer is signed.' };
const cleanUp = (fields: Partial<CleanUp>): CleanUp => ({ moves: [], stay: [], otherMoves: [], ...fields });
const listOf = (choice: Partial<CleanUp>, messages: ReadonlyArray<IndexedMessage>): unknown => moveListOf(cleanUp(choice), messages, ['Inbox'], AT);

describe('the move list: the messages of each move, with their ids', () => {
  it('a move takes the ids and the keys of the messages of its thread in the Inbox, and the time of the newest message of the thread', () => {
    const messages = [
      message('b', { utc: '2026-12-07T09:00:00Z', folder: 'inbox', subject: 'RE: The offer' }),
      message('a', { subject: 'Old subject' }),
      message('c', { note: 'Mailbox/other.md', utc: '2026-12-07T11:00:00Z' }),
    ];

    expect(listOf({ moves: [{ ...toArchive, rule: 'signed offers' }] }, messages)).toEqual({
      ok: true,
      value: {
        version: 1,
        at: AT,
        moves: [
          {
            thread: THREAD,
            subject: 'RE: The offer',
            from: 'Inbox',
            to: 'Archive 2026',
            rule: 'signed offers',
            summary: 'The offer is signed.',
            last: '2026-12-07T09:00:00Z',
            messages: [
              { id: 'AAMk-a', key: 'a' },
              { id: 'AAMk-b', key: 'b' },
            ],
          },
        ],
      },
    });
  });

  it('a message of the thread in another folder stays, and a draft stays and does not set the newest time', () => {
    const messages = [
      message('a'),
      message('sent', { folder: 'Sent Items', direction: 'sent', utc: '2026-12-07T10:00:00Z' }),
      message('draft', { direction: 'draft', utc: '2026-12-07T12:00:00Z' }),
    ];

    expect(listOf({ moves: [toArchive] }, messages)).toMatchObject({ ok: true, value: { moves: [{ last: '2026-12-07T10:00:00Z', messages: [{ id: 'AAMk-a', key: 'a' }] }] } });
  });

  it('a mail that the owner sent to the Inbox moves with its thread', () => {
    expect(listOf({ moves: [toArchive] }, [message('note', { direction: 'sent' })])).toMatchObject({ ok: true, value: { moves: [{ messages: [{ key: 'note' }] }] } });
  });

  it('a move out of another folder takes the messages of that folder', () => {
    const messages = [message('a'), message('b', { folder: 'To do' })];

    expect(listOf({ otherMoves: [{ ...toArchive, from: 'to do' }] }, messages)).toMatchObject({
      ok: true,
      value: { moves: [{ from: 'to do', to: 'Archive 2026', messages: [{ id: 'AAMk-b', key: 'b' }] }] },
    });
  });

  it('a message with no note is a thread of its own, by its key', () => {
    const choice = { ...toArchive, thread: '<alone@mail>' };

    expect(listOf({ moves: [choice] }, [message('<alone@mail>', { note: '' })])).toMatchObject({ ok: true, value: { moves: [{ messages: [{ key: '<alone@mail>' }] }] } });
  });

  it('a thread with no message in its source folder is refused, with its name', () => {
    const moved = [message('a', { folder: 'Archive 2026' })];

    expect(listOf({ moves: [toArchive] }, moved)).toEqual({ ok: false, error: { message: `cleanUp: ${THREAD} has no message in Inbox now` } });
    expect(listOf({ otherMoves: [{ ...toArchive, from: 'To do' }] }, moved)).toEqual({ ok: false, error: { message: `cleanUp: ${THREAD} has no message in To do now` } });
    expect(listOf({ moves: [toArchive] }, [])).toEqual({ ok: false, error: { message: `cleanUp: ${THREAD} has no message in Inbox now` } });
  });

  it('a message with no id refuses the move, with its thread', () => {
    const refused = { ok: false, error: { message: `cleanUp: ${THREAD} has a message with no id in the store` } };

    expect(listOf({ moves: [toArchive] }, [message('a'), message('b', { messageId: '' })])).toEqual(refused);
    expect(listOf({ moves: [toArchive] }, [message('a', { messageId: undefined })])).toEqual(refused);
  });

  it('with no clean-up, or no move, the list is empty; its text is JSON that ends with a line end', () => {
    const empty = { version: 1, at: AT, moves: [] } as const;

    expect(moveListOf(null, [message('a')], ['Inbox'], AT)).toEqual({ ok: true, value: empty });
    expect(listOf({ stay: [{ reason: 'not sure', threads: [THREAD] }] }, [message('a')])).toEqual({ ok: true, value: empty });
    expect(moveListText(empty)).toBe(`${JSON.stringify(empty, undefined, 2)}\n`);
  });
});
