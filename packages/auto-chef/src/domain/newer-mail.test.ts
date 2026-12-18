import { describe, expect, it } from 'bun:test';
import { mailListArguments, readMailList, stayReason } from './newer-mail.ts';

const NOTES = new Map([
  ['CONV-1', 'Mailbox/a.md'],
  ['CONV-2', 'Mailbox/a.md'],
  ['CONV-3', 'Mailbox/b.md'],
]);
const LINE = { thread: 'Mailbox/a.md', last: '2026-12-16T08:00:00Z', messages: [{ id: 'AAMk-a', key: '<a@mail>' }] };

const mail = (fields: object): object => ({
  conversationId: 'CONV-1',
  internetMessageId: '<new@mail>',
  receivedDateTime: '2026-12-17T09:00:00Z',
  isDraft: false,
  ...fields,
});
const listOf = (value: unknown, more: object = {}): string => JSON.stringify({ ok: true, data: { value }, ...more });
const reasonFor = (text: string, line: typeof LINE = LINE): string | undefined => stayReason(line, readMailList(text), NOTES);

const NEWER = 'a newer mail came in this thread';
const withMails = (mails: ReadonlyArray<object>): string | undefined => reasonFor(listOf(mails));

describe('a newer mail in the thread of a move', () => {
  it('asks for the mails of all the folders since the start of the collect', () => {
    expect(mailListArguments('2026-12-17T08:00:00.000Z')).toEqual([
      'list-mail-messages',
      '--filter=receivedDateTime ge 2026-12-17T08:00:00.000Z',
      '--select=conversationId,internetMessageId,receivedDateTime,isDraft',
      '--top=1000',
      '--output=json',
    ]);
  });

  it('a message after the last known one keeps the thread where it is, in each conversation of the thread', () => {
    expect(withMails([mail({})])).toBe(NEWER);
    expect(withMails([mail({ conversationId: 'CONV-2' })])).toBe(NEWER);
  });

  it('a different thread, a draft, and a message that the store knows do not', () => {
    const known = [mail({ internetMessageId: '<a@mail>' }), mail({ receivedDateTime: '2026-12-16T08:00:00Z' })];

    expect(withMails([])).toBeUndefined();
    expect(withMails([mail({ conversationId: 'CONV-3' }), mail({ conversationId: 'CONV-9' }), mail({ isDraft: true }), ...known])).toBeUndefined();
  });

  it('a message with no time that the code can read is a newer mail', () => {
    expect(withMails([mail({ receivedDateTime: undefined })])).toBe(NEWER);
  });

  it('a thread that the code cannot check stays', () => {
    const more = 'more than 1,000 mails came after the collect: run collect again';

    expect(reasonFor(listOf([]), { ...LINE, thread: 'Mailbox/c.md' })).toBe('the store has no conversation id of this thread');
    expect(reasonFor(listOf([], { nextLink: 'https://x' }))).toBe(more);
    expect(reasonFor(JSON.stringify({ ok: true, data: { value: [], '@odata.nextLink': 'https://x' } }))).toBe(more);
    expect(reasonFor(JSON.stringify({ ok: false, error: 'no token' }))).toBe('the new mails cannot be read: no token');
    for (const text of ['boom', '{"ok":true}', '{"ok":false}']) expect(reasonFor(text)).toBe('the new mails cannot be read: no list');
  });
});
