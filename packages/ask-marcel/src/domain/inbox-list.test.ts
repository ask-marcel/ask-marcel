import { describe, expect, it } from 'bun:test';
import type { InboxList } from './inbox-list.ts';
import { inboxListOf, inboxListText, parseInboxList } from './inbox-list.ts';
import type { IndexedMessage } from './message-index.ts';

const AT = '2026-12-08T01:58:00.000Z';

const message = (fields: Partial<IndexedMessage>): IndexedMessage => ({
  key: 'K',
  utc: '2026-12-07T08:00:00Z',
  direction: 'received',
  from: 'Sender One',
  subject: 'Subject',
  folder: 'Inbox',
  flag: '',
  categories: [],
  importance: 'normal',
  note: 'Mailbox/thread-a.md',
  to: [],
  position: '1/1',
  ...fields,
});

describe('the Inbox list of a run', () => {
  it('gives one thread for each thread note with a message in an Inbox folder, the newest first', () => {
    const messages = [
      message({ key: 'A1', note: 'Mailbox/a.md', subject: 'Offer', utc: '2026-12-07T08:00:00Z' }),
      message({ key: 'A2', note: 'Mailbox/a.md', subject: 'Re: Offer', folder: 'Sent Items', direction: 'sent', utc: '2026-12-07T09:00:00Z' }),
      message({ key: 'B1', note: 'Mailbox/b.md', subject: 'Report', folder: 'Shared in', utc: '2026-12-07T10:00:00Z' }),
      message({ key: 'C1', note: 'Mailbox/c.md', subject: 'Closed', folder: 'Archive 2026', utc: '2026-12-07T11:00:00Z' }),
      message({ key: 'D1', note: 'Mailbox/d.md', subject: 'No folder', folder: '', utc: '2026-12-07T12:00:00Z' }),
    ];

    expect(inboxListOf(messages, ['Inbox', 'shared IN'], AT)).toEqual({
      at: AT,
      folders: ['Inbox', 'shared IN'],
      threads: [
        { note: 'Mailbox/b.md', subject: 'Report', last: '2026-12-07T10:00:00Z' },
        { note: 'Mailbox/a.md', subject: 'Re: Offer', last: '2026-12-07T09:00:00Z' },
      ],
    });
  });

  it('a message with no thread note is a thread of its own, by its key', () => {
    const list = inboxListOf([message({ key: 'X1', note: '', subject: 'Alone' }), message({ key: 'X2', note: '', subject: 'Other' })], ['Inbox'], AT);

    expect(list.threads.map((thread) => thread.note)).toEqual(['X1', 'X2']);
  });

  it('an older message after a newer one does not change the subject and the time of the thread', () => {
    const messages = [message({ key: 'A2', subject: 'Re: Offer', utc: '2026-12-07T09:00:00Z' }), message({ key: 'A1', subject: 'Offer', utc: '2026-12-07T08:00:00Z' })];

    expect(inboxListOf(messages, ['Inbox'], AT).threads).toEqual([{ note: 'Mailbox/thread-a.md', subject: 'Re: Offer', last: '2026-12-07T09:00:00Z' }]);
  });

  it('no Inbox folder gives no thread', () => {
    expect(inboxListOf([message({})], [], AT)).toEqual({ at: AT, folders: [], threads: [] });
  });

  it('the file text reads back as the same list', () => {
    const list: InboxList = inboxListOf([message({})], ['Inbox'], AT);

    expect(inboxListText(list).endsWith('}\n')).toBe(true);
    expect(parseInboxList(inboxListText(list))).toEqual(list);
  });

  it('a file that is not an Inbox list reads as nothing', () => {
    expect(parseInboxList('not JSON')).toBeUndefined();
    expect(parseInboxList('[]')).toBeUndefined();
    expect(parseInboxList(JSON.stringify({ at: AT, folders: 'Inbox', threads: [] }))).toBeUndefined();
    expect(parseInboxList(JSON.stringify({ at: AT, folders: ['Inbox', 1], threads: [] }))).toBeUndefined();
    expect(parseInboxList(JSON.stringify({ at: AT, folders: ['Inbox'], threads: {} }))).toBeUndefined();
    expect(parseInboxList(JSON.stringify({ at: AT, folders: ['Inbox'], threads: [{ subject: 'x' }] }))).toBeUndefined();
    expect(parseInboxList(JSON.stringify({ at: AT, folders: ['Inbox'], threads: [null] }))).toBeUndefined();
    expect(parseInboxList(JSON.stringify({ at: 'later', folders: ['Inbox'], threads: [] }))).toBeUndefined();
  });

  it('reads the fields that it needs, and keeps a thread with only a note', () => {
    const text = JSON.stringify({ at: AT, folders: ['Inbox'], threads: [{ note: 'Mailbox/a.md' }], more: 1 });

    expect(parseInboxList(text)).toEqual({ at: AT, folders: ['Inbox'], threads: [{ note: 'Mailbox/a.md', subject: '', last: '' }] });
  });
});
