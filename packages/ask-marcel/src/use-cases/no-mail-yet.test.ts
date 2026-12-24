import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { err } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { ChangesSummary } from './changes.ts';
import { createChanges } from './changes.ts';
import { createDiff } from './diff.ts';
import { createDone } from './done.ts';
import type { Store } from './ports/store.ts';

const HOME = 'work/.marcel';
const STORE = `${HOME}/store`;
const INDEX = `${STORE}/Mailbox/_meta/messages.jsonl`;
const COLLECT = `${HOME}/collect-last.json`;
const LATER = `${HOME}/collect-later.json`;
const NOW = '2026-11-30T08:10:00.000Z';
const CHOSEN = `${STORE}/.chosen-sources.json`;
const COPY = `${HOME}/runs/2026-11-30T08-00-00Z/messages.jsonl`;
const SNAPSHOT = 'state/messages-2026-11-30T08-00-00Z.jsonl';
const collectText = (startedAt: string, endedAt: string): string => JSON.stringify({ ok: true, startedAt, endedAt, sources: [], agentPlugins: [] });
const mailbox = (more: object = {}): string =>
  JSON.stringify({ version: 1, sources: [{ kind: 'mailbox', name: 'Mailbox', reason: 'failed at listFolders: HTTP 429', ...more }], asked: [] });
const sync = (sources: ReadonlyArray<string>): string =>
  JSON.stringify({
    pid: 1,
    startedAt: '2026-11-30T07:00:00.000Z',
    window: { sinceDays: 3 },
    sources,
    background: false,
    earlier: null,
    end: { endedAt: '2026-11-30T07:10:00.000Z', ok: false, exitCode: 1, lastLine: 'HTTP 429' },
  });

const mail: IndexedMessage = {
  key: '<a1@mail>',
  utc: '2026-11-29T09:00:00Z',
  direction: 'received',
  from: 'Sam Lee',
  subject: 'Booking',
  folder: 'Inbox',
  flag: '',
  categories: [],
  importance: 'normal',
  note: 'Mailbox/threads/a1/a1.md',
  to: [],
  position: '1/1',
};

const diskOf = (texts: Readonly<Record<string, string>>): FilesFake =>
  createFilesFake({
    texts: {
      [COLLECT]: collectText('2026-11-30T08:00:00.000Z', '2026-11-30T08:05:00.000Z'),
      [LATER]: collectText('2026-11-30T12:00:00.000Z', '2026-11-30T12:05:00.000Z'),
      ...texts,
    },
    entries: { [STORE]: [{ name: 'Calendar', isFolder: true, modifiedAt: NOW }] },
    missing: [INDEX],
  });

const changesOn = async (files: FilesFake, indexes: Readonly<Record<string, ReadonlyArray<IndexedMessage>>> = {}, collect = COLLECT): Promise<ChangesSummary | string> => {
  const places = { home: HOME, storeFolder: STORE, workspace: 'work', marker: `${HOME}/store-sync.json` };
  const changes = createChanges({ files, store: createStoreFake({ indexes }), clock: createClockFake(NOW, 0), logger: createLoggerFake(), plugins: [], accounted: [], ...places });
  const result = await changes(collect);
  return result.ok ? result.value : result.error.step;
};

// What a run gives for a store with these files: its summary, or the step where it stops.
const outcomeOf = async (texts: Readonly<Record<string, string>>): Promise<string> => {
  const summary = await changesOn(diskOf(texts));
  return typeof summary === 'string' ? summary : 'a run';
};
const RECORD = `${HOME}/store-sync.json`;

describe('a store whose mail is not there yet', () => {
  it('a run goes on with the other sources, and the mail is news in the run after it came', async () => {
    const files = diskOf({ [CHOSEN]: mailbox() });

    const first = await changesOn(files);

    expect(typeof first !== 'string' && [first.baseline, first.news]).toEqual([true, 0]);
    expect(files.written[COPY]).toBe('');
    const closed = await createDone({ files, logger: createLoggerFake(), home: HOME, workspace: 'work', storeFolder: STORE, plugins: [], agentPlugins: [] })(COLLECT);
    expect(closed.ok && closed.value.moved).toBe(true);
    expect(files.written[`${HOME}/${SNAPSHOT}`]).toBe('');

    const second = await changesOn(files, { [`${HOME}/${SNAPSHOT}`]: [], [INDEX]: [mail] }, LATER);
    expect(typeof second !== 'string' && [second.nothingNew, second.news]).toEqual([false, 1]);
  });

  it('it goes on too when Microsoft refuses the mail for good, and when an older sync tool forgot it', async () => {
    const refused = mailbox({ refused: ['2026-11-28', '2026-11-29', '2026-11-30'] });

    expect(await outcomeOf({ [CHOSEN]: refused })).toBe('a run');
    expect(await outcomeOf({ [RECORD]: sync(['--mailbox', '--calendar']) })).toBe('a run');
  });

  it('it stops when nothing says why the store has no mail, and it goes on when the list of the sync tool names none', async () => {
    const calendar = JSON.stringify({ version: 1, sources: [{ kind: 'calendar', name: 'Calendar' }] });

    expect(await outcomeOf({ [CHOSEN]: calendar })).toBe('a run');
    expect(await outcomeOf({ [RECORD]: sync(['--calendar']) })).toBe('readMessageIndex');
    expect(await outcomeOf({ [RECORD]: 'no record' })).toBe('readMessageIndex');
  });

  it('it stops when the list of the messages is there and cannot be read, also while more mail is awaited', async () => {
    const store: Store = { ...createStoreFake(), readMessageIndex: async (path) => err({ kind: 'read-failed', path, message: 'disk error' }) };
    const places = { home: HOME, storeFolder: STORE, workspace: 'work', marker: RECORD };

    const run = await createChanges({
      files: diskOf({ [CHOSEN]: mailbox() }),
      store,
      clock: createClockFake(NOW, 0),
      logger: createLoggerFake(),
      plugins: [],
      accounted: [],
      ...places,
    })(COLLECT);

    expect(!run.ok && [run.error.step, run.error.cause]).toEqual(['readMessageIndex', 'read-failed']);
  });

  it('diff compares the drafts with an empty mailbox, and does not stop', async () => {
    const snapshot = `${HOME}/learn/snapshots/2026-11-29T08-00-00Z`;
    const files = createFilesFake({
      texts: {
        [COLLECT]: collectText('2026-11-30T08:00:00.000Z', '2026-11-30T08:05:00.000Z'),
        [CHOSEN]: mailbox(),
        [`${snapshot}/meta.json`]: JSON.stringify({ takenAt: '2026-11-29T08:00:00.000Z' }),
        [`${snapshot}/drafts.json`]: '[]',
        [`${snapshot}/moves.json`]: '[]',
      },
      folders: { [`${HOME}/learn/snapshots`]: ['2026-11-29T08-00-00Z'] },
      entries: { [`${HOME}/learn/snapshots`]: [{ name: '2026-11-29T08-00-00Z', isFolder: true, modifiedAt: NOW }] },
    });

    const facts = await createDiff({ files, store: createStoreFake(), clock: createClockFake(NOW, 0), logger: createLoggerFake(), home: HOME, storeFolder: STORE })(COLLECT);

    expect(facts.ok ? facts.value.snapshot : facts.error).toBe('2026-11-29T08-00-00Z');
  });
});
