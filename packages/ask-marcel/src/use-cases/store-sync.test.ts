import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import type { Earlier, StoreSync } from '../domain/store-sync.ts';
import { extensionFor, isExtensionMessage, isExtensionNote, NO_RESULT, OVER_LIMIT, sourceOf } from '../domain/store-sync.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { LoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { FolderEntry } from './ports/files.ts';
import { earlierNow, readStoreSync } from './store-sync.ts';

const MARKER = 'work/.marcel/store-sync.json';
const STORE = 'work/.marcel/store';
const NOW = new Date('2026-11-30T08:00:00.000Z');
// The limit of 4 hours and its margin of 10 minutes.
const LIMIT_MS = 15_000_000;

const record: StoreSync = {
  pid: 4242,
  startedAt: '2026-11-30T07:00:00.000Z',
  window: { since: '2026-11-16' },
  sources: ['--mailbox'],
  background: true,
  earlier: { firstDay: '2026-11-26', sources: ['Mailbox'] },
  end: null,
};

type Read = Awaited<ReturnType<typeof readStoreSync>>;

const readOf = async (text: string | undefined, running: ReadonlyArray<number> = [], now: Date = NOW): Promise<{ readonly read: Read; readonly logger: LoggerFake }> => {
  const logger = createLoggerFake();
  const files = createFilesFake({ texts: text === undefined ? {} : { [MARKER]: text } });
  const read = await readStoreSync({ files, processes: createProcessesFake({}, { running }), logger, marker: MARKER }, now);
  return { read, logger };
};

const folder = (name: string): FolderEntry => ({ name, isFolder: true, modifiedAt: '2026-11-30T00:00:00.000Z' });
const mail = (utc: string): IndexedMessage => ({
  key: utc,
  utc,
  direction: 'received',
  from: 'Sam Lee',
  subject: 'Hello',
  folder: 'Inbox',
  flag: '',
  categories: [],
  importance: 'normal',
  note: 'Mailbox/a.md',
  to: [],
  position: '1/1',
});

const earlierWith = async (
  entries: FilesFakeSeed['entries'],
  messages: ReadonlyArray<IndexedMessage> | undefined,
  previous?: StoreSync,
  failEntriesAt: ReadonlyArray<string> = []
): Promise<Earlier | null> => {
  const files = createFilesFake({ entries, failEntriesAt });
  const reader = createStoreFake({ indexes: messages === undefined ? {} : { [`${STORE}/Mailbox/_meta/messages.jsonl`]: messages } });
  const read = previous === undefined ? undefined : { sync: previous, status: previous.end?.ok === true ? ('done' as const) : ('failed' as const), lastLine: '' };
  return earlierNow({ files, reader, store: STORE, now: NOW }, read);
};

describe('reading the record of the last store sync', () => {
  it('a record reads back as written, in each of its allowed shapes', async () => {
    const shapes: ReadonlyArray<StoreSync> = [
      record,
      { ...record, window: { sinceDays: 0 }, earlier: null },
      { ...record, window: { since: 'all' }, earlier: { firstDay: null, sources: [] } },
      { ...record, end: { endedAt: '2026-11-30T07:30:00.000Z', ok: false, exitCode: null, lastLine: 'stopped after 14400 seconds' } },
    ];

    for (const shape of shapes) {
      const { read } = await readOf(JSON.stringify(shape), [4242]);
      expect(read?.sync).toEqual(shape);
    }
    const none = await readOf(undefined);
    expect([none.read, none.logger.calls]).toEqual([undefined, []]);
  });

  it('a record with a field that is missing or of the wrong kind is no sync, and is logged', async () => {
    const end = { endedAt: '2026-11-30T07:30:00.000Z', ok: true, exitCode: 0, lastLine: 'done' };
    const broken: ReadonlyArray<Record<string, unknown>> = [
      { ...record, pid: 0 },
      { ...record, pid: 1.5 },
      { ...record, pid: '4242' },
      { ...record, startedAt: 'soon' },
      { ...record, window: {} },
      { ...record, window: { sinceDays: -1 } },
      { ...record, window: { sinceDays: 1.5 } },
      { ...record, window: { sinceDays: '3' } },
      { ...record, sources: '--mailbox' },
      { ...record, sources: ['--mailbox', 3] },
      { ...record, background: 'yes' },
      { ...record, earlier: undefined },
      { ...record, earlier: { firstDay: '2026-13-01', sources: [] } },
      { ...record, earlier: { firstDay: 20_261_126, sources: [] } },
      { ...record, earlier: { firstDay: null, sources: [1] } },
      { ...record, earlier: { firstDay: null } },
      { ...record, end: undefined },
      { ...record, end: { ...end, endedAt: 'later' } },
      { ...record, end: { ...end, ok: 'yes' } },
      { ...record, end: { ...end, exitCode: 1.5 } },
      { ...record, end: { ...end, exitCode: undefined } },
      { ...record, end: { ...end, lastLine: 3 } },
    ];

    for (const shape of broken) {
      const { read, logger } = await readOf(JSON.stringify(shape), [4242]);
      expect([JSON.stringify(shape), read]).toEqual([JSON.stringify(shape), undefined]);
      expect(logger.calls).toEqual([{ level: 'warn', event: 'store-sync.unreadable', meta: { cause: 'invalid' } }]);
    }
  });

  it('a sync runs while it has no end, its process is there, and it is within 4 hours and 10 minutes of its start', async () => {
    const started = Date.parse(record.startedAt);
    const at = (ms: number): Date => new Date(started + ms);
    const statusOf = async (sync: StoreSync, running: ReadonlyArray<number>, now: Date): Promise<ReadonlyArray<unknown>> => {
      const { read } = await readOf(JSON.stringify(sync), running, now);
      return [read?.status, read?.lastLine];
    };

    expect(await statusOf(record, [4242], at(LIMIT_MS - 1))).toEqual(['running', '']);
    expect(await statusOf(record, [4242], at(LIMIT_MS))).toEqual(['failed', OVER_LIMIT]);
    expect(await statusOf(record, [], NOW)).toEqual(['failed', NO_RESULT]);
    const ended = { endedAt: '2026-11-30T07:30:00.000Z', exitCode: 1, lastLine: 'failed at sync' };
    expect(await statusOf({ ...record, end: { ...ended, ok: false } }, [4242], NOW)).toEqual(['failed', 'failed at sync']);
    expect(await statusOf({ ...record, end: { ...ended, ok: true } }, [], NOW)).toEqual(['done', 'failed at sync']);
  });
});

describe('what the store holds before a new sync', () => {
  it('the sources are the top folders and the folders inside a category folder; ask-marcel-office-sync folders, Picked and a folder that cannot be listed give none', async () => {
    const entries = {
      [STORE]: [folder('Mailbox'), folder('Teams'), folder('OneDrive'), folder('Picked'), folder('_archive'), folder('.cache'), { name: 'a.md', isFolder: false, modifiedAt: '' }],
      [`${STORE}/Teams`]: [folder('Operations'), folder('_meta')],
    };

    expect(await earlierWith(entries, [mail('2026-11-27T09:00:00Z')], undefined, [`${STORE}/OneDrive`])).toEqual({
      firstDay: '2026-11-27',
      sources: ['Mailbox', 'Teams/Operations'],
    });
    expect(await earlierWith(entries, undefined)).toEqual({ firstDay: null, sources: ['Mailbox', 'Teams/Operations'] });
    expect(await earlierWith(entries, [])).toEqual({ firstDay: null, sources: ['Mailbox', 'Teams/Operations'] });
    expect(await earlierWith({ [STORE]: [folder('Picked')] }, [mail('2026-11-27T09:00:00Z')])).toBeNull();
  });

  it('a sync before that ended well gives its window: a count of days counts back from now, and all gives no first day', async () => {
    const entries = { [STORE]: [folder('Mailbox')] };
    const done = { endedAt: '2026-11-29T08:20:00.000Z', ok: true, exitCode: 0, lastLine: '' };

    expect(await earlierWith(entries, [], { ...record, window: { sinceDays: 3 }, end: done })).toEqual({ firstDay: '2026-11-27', sources: ['Mailbox'] });
    expect(await earlierWith(entries, [], { ...record, window: { since: 'all' }, end: done })).toEqual({ firstDay: null, sources: ['Mailbox'] });
    expect(await earlierWith(entries, [mail('2026-11-20T09:00:00Z')], { ...record, earlier: null, end: null })).toEqual({ firstDay: '2026-11-20', sources: ['Mailbox'] });
  });
});

describe('what an extension of the store added', () => {
  const earlier: Earlier = { firstDay: '2026-11-14', sources: ['Mailbox', 'Calendar', 'Chats', 'Notes', 'Teams/Operations'] };

  it('a note of a source the store did not hold, or a chat or calendar note of a day before the first day, is what the extension added', () => {
    const added = (path: string): boolean => isExtensionNote(earlier, path);

    expect(['Teams/Sales/General/Kick-off.md', 'Chats/Budget/2026-11-13.md', 'Calendar/2026-11-13/Review.md', 'OneDrive/Docs/a.md'].map((path) => added(path))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(
      ['Teams/Operations/General/a.md', 'Chats/Budget/2026-11-14.md', 'Calendar/2026-11-14/Review.md', 'Notes/2026-11-01/a.md', 'Chats/Budget/notes.md'].map((path) => added(path))
    ).toEqual([false, false, false, false, false]);
    expect(isExtensionNote({ ...earlier, firstDay: null }, 'Chats/Budget/2026-11-01.md')).toBe(false);
    expect([sourceOf('Mailbox'), sourceOf('Teams'), sourceOf('Teams/Sales/General/a.md'), sourceOf('Calendar/2026-11-13/a.md')]).toEqual([
      'Mailbox',
      'Teams',
      'Teams/Sales',
      'Calendar',
    ]);
  });

  it('a new message received before the first day is what the extension added; with no first day, none is', () => {
    expect([isExtensionMessage(earlier, '2026-11-13T23:59:59Z'), isExtensionMessage(earlier, '2026-11-14T00:00:00Z')]).toEqual([true, false]);
    expect(isExtensionMessage({ ...earlier, firstDay: null }, '2026-11-01T09:00:00Z')).toBe(false);
  });

  it('the extension counts for a cursor before its end, or before its start while it has no end', () => {
    const ended = { ...record, end: { endedAt: '2026-11-30T07:30:00.000Z', ok: true, exitCode: 0, lastLine: '' } };

    expect(extensionFor(ended, '2026-11-30T07:29:59.999Z')).toEqual(record.earlier!);
    expect(extensionFor(ended, '2026-11-30T07:30:00.000Z')).toBeUndefined();
    expect(extensionFor(record, '2026-11-30T06:59:59.999Z')).toEqual(record.earlier!);
    expect(extensionFor(record, '2026-11-30T07:00:00.000Z')).toBeUndefined();
    expect([extensionFor(undefined, '2026-11-30T00:00:00.000Z'), extensionFor({ ...record, earlier: null }, '2026-11-01T00:00:00.000Z')]).toEqual([undefined, undefined]);
  });
});
