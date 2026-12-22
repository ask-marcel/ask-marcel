import { describe, expect, it } from 'bun:test';
import type { RecordedItem } from './reading-account.ts';
import { plainOf } from './reading-account.ts';
import { hashesOf, hashLines, itemsOf, jsonLines, newsRowsOf, recordedOf } from './reading-sources.ts';

describe('the news rows of changes.jsonl', () => {
  it('are each new mail, each changed note and each plugin output of the news, and no change of the owner', () => {
    const rows = jsonLines([
      { source: 'mail', group: 'news', kind: 'new', key: '<a@x>', at: '2026-12-18T08:05:00Z', from: 'A', subject: 'Offer', folder: 'Inbox', note: 'n', changes: [] },
      { source: 'mail', group: 'owner', kind: 'new', key: '<b@x>', at: '2026-12-18T08:06:00Z', from: 'Owner', subject: 'Re', folder: 'Sent Items' },
      { source: 'mail', group: 'news', kind: 'changed', key: '<c@x>', at: 'x' },
      { source: 'file', group: 'news', kind: 'changed', path: 'Chats/Team/2026-12-18.md', at: '2026-12-18T08:07:00Z' },
      { source: 'plugin', group: 'news', kind: 'changed', plugin: 'transcripts', path: 'call.md', at: '2026-12-18T08:08:00Z' },
      { source: 'other', group: 'news' },
    ]);

    expect(newsRowsOf(`${rows}not json\n`)).toEqual([
      { source: 'mail', key: '<a@x>', at: '2026-12-18T08:05:00Z', from: 'A', subject: 'Offer', folder: 'Inbox' },
      { source: 'file', path: 'Chats/Team/2026-12-18.md', at: '2026-12-18T08:07:00Z' },
      { source: 'plugin', plugin: 'transcripts', path: 'call.md', at: '2026-12-18T08:08:00Z' },
    ]);
  });

  it('give empty fields for a row with missing values', () => {
    expect(newsRowsOf(jsonLines([{ source: 'file', group: 'news', path: 7 }]))).toEqual([{ source: 'file', path: '', at: '' }]);
  });
});

describe('the saved items', () => {
  const ITEM: RecordedItem = {
    id: 'mail-1',
    kind: 'mail',
    source: 's',
    title: 't',
    at: 'a',
    text: 'x',
    attachments: ['a.pdf (1 KB)'],
    marks: ['m'],
    carried: '2026-12-17T07-00-00Z',
    runs: 2,
    state: 'to-read',
    rule: 'mail | from | a@example.com',
  };

  it('come back the same from their JSON lines', () => {
    expect(recordedOf(jsonLines([ITEM]))).toEqual([ITEM]);
    const plain = plainOf(ITEM);
    expect(itemsOf(jsonLines([plain]))).toEqual([plain]);
  });

  it('leave out a line with no id, a wrong kind or a wrong state, and fill the missing fields', () => {
    const lines = jsonLines([
      { ...ITEM, id: '' },
      { ...ITEM, kind: 'mails' },
      { ...ITEM, state: 'gone' },
      { id: 'chat-2', kind: 'chat', state: 'skipped', runs: 'x' },
    ]);

    expect(recordedOf(lines)).toEqual([
      { id: 'chat-2', kind: 'chat', source: '', title: '', at: '', text: '', attachments: [], marks: [], carried: null, runs: 0, state: 'skipped', rule: null },
    ]);
  });
});

describe('the hash snapshot of the notes', () => {
  it('reads each line with a path and a hash, and writes the lines sorted by path', () => {
    const hashes = hashesOf(`${jsonLines([{ path: 'b.md', hash: '2' }, { path: 'a.md', hash: '1' }, { path: 'c.md' }])}bad\n`);

    expect(hashes.entries().toArray()).toEqual([
      ['b.md', '2'],
      ['a.md', '1'],
    ]);
    expect(hashLines(hashes)).toBe('{"path":"a.md","hash":"1"}\n{"path":"b.md","hash":"2"}\n');
  });
});

describe('the news rows and the hashes, in more cases', () => {
  it('read a new note as a note row, not a mail row', () => {
    expect(newsRowsOf(jsonLines([{ source: 'file', group: 'news', kind: 'new', path: 'Chats/Team/2026-12-18.md', at: '2026-12-18T08:07:00Z' }]))).toEqual([
      { source: 'file', path: 'Chats/Team/2026-12-18.md', at: '2026-12-18T08:07:00Z' },
    ]);
  });

  it('leave out a hash line with no path', () => {
    expect(hashesOf(jsonLines([{ hash: '3' }])).size).toBe(0);
  });
});
