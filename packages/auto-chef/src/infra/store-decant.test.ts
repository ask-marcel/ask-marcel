import { afterAll, describe, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createDecantStore } from './store-decant.ts';

const root = mkdtempSync(path.join(tmpdir(), 'auto-chef-store-'));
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
const notes = mkdtempSync(path.join(tmpdir(), 'auto-chef-notes-'));

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
  rmSync(notes, { recursive: true, force: true });
});

describe('reading the decant store from disk', () => {
  it('the message index gives each message with its key, and a line that is not a message is counted, not read', async () => {
    const index = await createDecantStore().readMessageIndex(path.join(meta, 'messages.jsonl'));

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

    const missing = await createDecantStore().readMessageIndex(path.join(root, 'absent.jsonl'));

    expect(!missing.ok && missing.error.kind).toBe('not-found');
  });

  // decant moves the old version of a note to `_archive/<day>/<same path>` with a rename (decant
  // `src/use-cases/put-aside.ts`). The reading account finds the version at the cursor by the time of that copy.
  it('a note moved into the archive keeps the time of its version', async () => {
    const store = mkdtempSync(path.join(tmpdir(), 'auto-chef-archive-'));
    const note = path.join(store, 'Chats', 'Team', '2026-12-17.md');
    const archived = path.join(store, '_archive', '2026-12-18', 'Chats', 'Team', '2026-12-17.md');
    mkdirSync(path.dirname(note), { recursive: true });
    mkdirSync(path.dirname(archived), { recursive: true });
    writeFileSync(note, '### 08:00 · A');
    utimesSync(note, new Date('2026-12-17T08:00:00Z'), new Date('2026-12-17T08:00:00Z'));
    renameSync(note, archived);
    const files = await createDecantStore().listFiles(store);
    rmSync(store, { recursive: true, force: true });

    expect(files.ok ? files.value : []).toEqual([{ path: '_archive/2026-12-18/Chats/Team/2026-12-17.md', modifiedAt: '2026-12-17T08:00:00.000Z', bytes: 14 }]);
  });

  it('the files of the store are listed with their path from the store folder and their last change in UTC', async () => {
    const files = await createDecantStore().listFiles(root);

    expect(files.ok && files.value.find((file) => file.path === 'Teams/Ops/post.md')).toEqual({ path: 'Teams/Ops/post.md', modifiedAt: '2026-11-17T07:00:00.000Z', bytes: 6 });
    expect(files.ok && files.value.map((file) => file.path).toSorted((a, b) => a.localeCompare(b))).toEqual(['Mailbox/_meta/messages.jsonl', 'Teams/Ops/post.md']);

    const missing = await createDecantStore().listFiles(path.join(root, 'absent'));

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
    const store = createDecantStore();

    expect(await store.readMessageText(path.join(thread, 't1.md'), 2)).toEqual({ ok: true, value: 'Hello Sam,\nThe booking works again.' });
    expect(await store.readMessageText(path.join(thread, 't1.md'), 1)).toEqual({ ok: true, value: 'Hello, the booking fails.' });

    const absent = await store.readMessageText(path.join(thread, 't1.md'), 3);
    const noNote = await store.readMessageText(path.join(thread, 'absent.md'), 1);

    expect(!absent.ok && absent.error.kind).toBe('not-found');
    expect(!noNote.ok && noNote.error.kind).toBe('not-found');
  });
});
