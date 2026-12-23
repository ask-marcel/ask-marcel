import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Recipient } from '../domain/message-index.ts';
import { createOfficeStore } from './store-office.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-store-'));
const meta = path.join(root, 'Mailbox', '_meta');
mkdirSync(meta, { recursive: true });
mkdirSync(path.join(root, 'Teams', 'Ops'), { recursive: true });

const row = (fields: Record<string, unknown>): string =>
  JSON.stringify({
    date: '2026-11-17',
    utc: '2026-11-17T07:30:00Z',
    direction: 'received',
    from: 'Sam Lee',
    from_email: 's.lee@example.com',
    subject: 'Booking failed',
    folder: 'Inbox',
    flag: '',
    categories: ['Blue'],
    importance: 'normal',
    note: 'Mailbox/threads/a/a.md',
    position: '1/2',
    to_emails: ['owner@example.com'],
    message_id: 'AAMk-1',
    internet_message_id: '<a1@mail>',
    ...fields,
  });

writeFileSync(
  path.join(meta, 'messages.jsonl'),
  [
    row({}),
    row({ internet_message_id: '', message_id: 'AAMk-2', direction: 'draft', categories: 'none' }),
    row({ message_id: undefined }),
    '{ not json',
    row({ utc: '' }),
    row({ direction: 'unknown' }),
    '',
  ].join('\n')
);
writeFileSync(path.join(root, 'Teams', 'Ops', 'post.md'), '# Post');
utimesSync(path.join(root, 'Teams', 'Ops', 'post.md'), new Date('2026-11-17T07:00:00Z'), new Date('2026-11-17T07:00:00Z'));

// The thread note test has its own folder: the listing test reads the whole store folder.
const notes = mkdtempSync(path.join(tmpdir(), 'ask-marcel-notes-'));

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(notes, { recursive: true, force: true });
});

describe('reading the ask-marcel-office-sync store from disk', () => {
  it('the message index gives each message with its key, and a line that is not a message is counted, not read', async () => {
    const index = await createOfficeStore().readMessageIndex(path.join(meta, 'messages.jsonl'));

    expect(index).toEqual({
      ok: true,
      value: {
        messages: [
          {
            key: '<a1@mail>',
            messageId: 'AAMk-1',
            utc: '2026-11-17T07:30:00Z',
            direction: 'received',
            from: 'Sam Lee',
            subject: 'Booking failed',
            folder: 'Inbox',
            flag: '',
            categories: ['Blue'],
            importance: 'normal',
            note: 'Mailbox/threads/a/a.md',
            to: ['owner@example.com'],
            position: '1/2',
          },
          {
            key: 'AAMk-2',
            messageId: 'AAMk-2',
            utc: '2026-11-17T07:30:00Z',
            direction: 'draft',
            from: 'Sam Lee',
            subject: 'Booking failed',
            folder: 'Inbox',
            flag: '',
            categories: [],
            importance: 'normal',
            note: 'Mailbox/threads/a/a.md',
            to: ['owner@example.com'],
            position: '1/2',
          },
          {
            key: '<a1@mail>',
            messageId: '',
            utc: '2026-11-17T07:30:00Z',
            direction: 'received',
            from: 'Sam Lee',
            subject: 'Booking failed',
            folder: 'Inbox',
            flag: '',
            categories: ['Blue'],
            importance: 'normal',
            note: 'Mailbox/threads/a/a.md',
            to: ['owner@example.com'],
            position: '1/2',
          },
        ],
        badLines: 3,
      },
    });

    const missing = await createOfficeStore().readMessageIndex(path.join(root, 'absent.jsonl'));

    expect(!missing.ok && missing.error.kind).toBe('not-found');
  });

  it('the index gives each person in To and Cc with the name and the address, and nothing when a list is missing or does not fit', async () => {
    const file = path.join(notes, 'recipients.jsonl');
    const lists = { to: ['Ann Example'], to_emails: ['ann@example.com'], cc: ['Ben Example', 'Carl Example'], cc_emails: ['ben@example.com', 'carl@example.com'] };
    const odd = [{ to: undefined }, { to_emails: undefined }, { cc: undefined }, { cc_emails: undefined }, { cc: ['Ben Example'] }, { cc: 'Ben Example' }];
    const rows = [lists, { ...lists, cc: [], cc_emails: [] }, ...odd.map((one) => ({ ...lists, ...one }))];
    writeFileSync(file, rows.map((one) => row(one)).join('\n'));

    const index = await createOfficeStore().readMessageIndex(file);

    const ann: Recipient = { field: 'to', address: 'ann@example.com', name: 'Ann Example' };
    const copies: ReadonlyArray<Recipient> = [
      { field: 'cc', address: 'ben@example.com', name: 'Ben Example' },
      { field: 'cc', address: 'carl@example.com', name: 'Carl Example' },
    ];
    expect(index.ok && index.value.messages.map((message) => message.recipients ?? 'none')).toEqual([[ann, ...copies], [ann], ...odd.map(() => 'none' as const)]);
  });

  it('the files of the store are listed with their path from the store folder and their last change in UTC', async () => {
    const files = await createOfficeStore().listFiles(root);

    expect(files.ok && files.value.find((file) => file.path === 'Teams/Ops/post.md')).toEqual({ path: 'Teams/Ops/post.md', modifiedAt: '2026-11-17T07:00:00.000Z' });
    expect(files.ok && files.value.map((file) => file.path).toSorted((a, b) => a.localeCompare(b))).toEqual(['Mailbox/_meta/messages.jsonl', 'Teams/Ops/post.md']);

    const missing = await createOfficeStore().listFiles(path.join(root, 'absent'));

    expect(!missing.ok && missing.error.kind).toBe('not-found');
  });

  it('the own text of one message is read from its section of the thread note, with no heading and no data line', async () => {
    const thread = path.join(notes, 'Mailbox', 'threads', 't1');
    mkdirSync(thread, { recursive: true });
    const note = [
      '---',
      'subject: "Booking"',
      '---',
      '',
      '# Booking',
      '',
      '## 2026-11-29 09:00 — Sam Lee to Owner',
      '',
      'from s.lee@example.com · to owner@example.com · folder Inbox',
      '',
      'Hello, the booking fails.',
      '',
      '## 2026-11-29 10:00 — Owner to Sam Lee',
      '',
      'from owner@example.com · to s.lee@example.com · folder Sent Items',
      '',
      'Hello Sam,',
      'The booking works again.',
      '',
    ].join('\n');
    writeFileSync(path.join(thread, 't1.md'), note);
    const store = createOfficeStore();

    expect(await store.readMessageText(path.join(thread, 't1.md'), 2)).toEqual({ ok: true, value: 'Hello Sam,\nThe booking works again.' });
    expect(await store.readMessageText(path.join(thread, 't1.md'), 1)).toEqual({ ok: true, value: 'Hello, the booking fails.' });

    const absent = await store.readMessageText(path.join(thread, 't1.md'), 3);
    const noNote = await store.readMessageText(path.join(thread, 'absent.md'), 1);

    expect(!absent.ok && absent.error.kind).toBe('not-found');
    expect(!noNote.ok && noNote.error.kind).toBe('not-found');
  });
});
