import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { StoreFile } from './ports/store.ts';
import { createChanges } from './changes.ts';

const HOME = 'work/.auto-chef';
const STORE = `${HOME}/store`;
const NOW = '2026-12-22T08:05:00.000Z';
const CURSOR = '2026-12-21T08:00:00.000Z';
const SNAPSHOT = 'state/messages-2026-12-21T08-00-00Z.jsonl';
const COLLECT = 'work/collect.json';
const CHANGES = `${HOME}/runs/2026-12-22T08-00-00Z/changes.jsonl`;

const message = (key: string, folder: string, fields: Partial<IndexedMessage> = {}): IndexedMessage => ({
  key,
  messageId: `id of ${key} in ${folder}`,
  utc: '2026-12-20T09:00:00Z',
  direction: 'received',
  from: 'Ann Example',
  subject: 'Note',
  folder,
  flag: '',
  categories: [],
  importance: 'normal',
  note: 'Mailbox/note.md',
  to: [],
  position: '1/1',
  ...fields,
});
const SENT = { direction: 'sent' } as const;

type Seed = {
  readonly before?: ReadonlyArray<IndexedMessage>;
  readonly now?: ReadonlyArray<IndexedMessage>;
  // The changed notes of the store, by path, with their text. A note with no text cannot be read.
  readonly notes?: Readonly<Record<string, string | undefined>>;
  readonly log?: ReadonlyArray<Readonly<Record<string, unknown>>>;
};

// One line for each change that `changes` gives, and the count of the own writes that it left out.
const run = async ({ before = [], now = [], notes = {}, log = [] }: Seed): Promise<{ readonly rows: ReadonlyArray<string>; readonly ownWrites: number }> => {
  const texts: Record<string, string> = {
    [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-12-22T08:00:00.000Z', sources: [], agentPlugins: [] }),
    [`${HOME}/state.json`]: JSON.stringify({ cursor: CURSOR, snapshot: SNAPSHOT }),
    [`${HOME}/writes.jsonl`]: log.map((line) => `${JSON.stringify(line)}\n`).join(''),
  };
  for (const [path, text] of Object.entries(notes)) if (text !== undefined) texts[`${STORE}/${path}`] = text;
  const files = createFilesFake({ texts });
  const listed: ReadonlyArray<StoreFile> = Object.keys(notes).map((path) => ({ path, modifiedAt: '2026-12-22T07:00:00Z' }));
  const store = createStoreFake({ indexes: { [`${HOME}/${SNAPSHOT}`]: before, [`${STORE}/Mailbox/_meta/messages.jsonl`]: now }, files: listed });
  const places = { home: HOME, storeFolder: STORE, workspace: 'work', marker: `${HOME}/store-sync.json` };
  const changes = createChanges({ files, store, clock: createClockFake(NOW, 0), logger: createLoggerFake(), plugins: [], accounted: [], ...places });
  const found = await changes(COLLECT);
  const rows = (files.written[CHANGES] ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as { readonly kind: string; readonly folder?: string; readonly path?: string; readonly changes?: ReadonlyArray<{ readonly before: string }> });
  const named = rows.map(({ kind, folder, path, changes: fields }) => [kind, ...(fields ?? []).map((field) => `${field.before} ->`), folder ?? path].join(' '));
  // A run that stops gives no rows, which must never pass for "no change".
  return found.ok ? { rows: named, ownWrites: found.value.ownWrites } : { rows: [found.error.message], ownWrites: -1 };
};

describe('a mail with two copies: the owner wrote to himself, or to a list that he is on', () => {
  const [sent, inbox] = [message('<n1@mail>', 'Sent Items', SENT), message('<n1@mail>', 'Inbox', SENT)];

  it('with nothing changed, no copy is a change, whatever the order of the copies', async () => {
    expect(await run({ before: [sent, inbox], now: [sent, inbox] })).toMatchObject({ rows: [] });
    expect(await run({ before: [sent, inbox], now: [inbox, sent] })).toMatchObject({ rows: [] });
  });

  it('a move of one copy is one change, from its own folder', async () => {
    expect(await run({ before: [sent, inbox], now: [message('<n1@mail>', 'Archive', SENT), sent] })).toMatchObject({ rows: ['changed Inbox -> Archive'] });
  });

  it('a copy that comes later is new, and a copy that goes is a removal of that copy only', async () => {
    expect(await run({ before: [sent], now: [sent, inbox] })).toMatchObject({ rows: ['new Inbox'] });
    expect(await run({ before: [sent, inbox], now: [sent] })).toMatchObject({ rows: ['removed Inbox'] });
  });
});

const note = (...lines: ReadonlyArray<string>): string => ['---', 'source: Planner', ...lines, 'synced_at: "2026-12-22T07:00:00Z"', '---', '', 'task_id: not-an-id'].join('\n');

describe('a write of the run that the log names by its Graph id', () => {
  const AFTER = '2026-12-21T09:00:00Z';
  const [TASK, EVENT, OTHER] = ['Planner/Team/Card.md', 'Calendar/2026-12-21/Prep.md', 'To Do/Tasks/Call.md'];
  const notes = {
    [TASK]: note('last_modified: 2026-12-21T09:00:00Z\ntask_id: "0-task=="'),
    [EVENT]: note('last_modified: 2026-12-21T09:00:00Z\nevent_id: AAMkEvent='),
    [OTHER]: note('task_id: AAMkOther='),
  };
  const changedNotes = Object.keys(notes).map((path) => `changed ${path}`);

  it('is not a change of the owner: the task and the calendar draft are left out, and a task that the log does not name stays', async () => {
    const log = [
      { at: AFTER, kind: 'task-added', id: '0-task==' },
      { at: AFTER, kind: 'calendar-draft-created', id: 'AAMkEvent=' },
    ];

    expect(await run({ notes, log })).toEqual({ rows: [`changed ${OTHER}`], ownWrites: 2 });
  });

  it('a line of before the cursor, an id outside the front matter, and a note that cannot be read or has no front matter, hide nothing', async () => {
    const before = [{ at: '2026-12-20T09:00:00Z', kind: 'task-added', id: '0-task==' }];

    expect(await run({ notes, log: before })).toEqual({ rows: changedNotes, ownWrites: 0 });
    expect(await run({ notes, log: [{ at: AFTER, kind: 'task-added', id: 'not-an-id' }] })).toEqual({ rows: changedNotes, ownWrites: 0 });
    const bare = { [TASK]: undefined, [EVENT]: 'task_id: AAMk1\n---\n', [OTHER]: '---\ntask_id: AAMk1\n' };
    expect(await run({ notes: bare, log: [{ at: AFTER, kind: 'task-added', id: 'AAMk1' }] })).toMatchObject({ ownWrites: 0 });
  });

  it('a draft that the log names by its id only is left out too, and a mail with no id in the index stays', async () => {
    const draft = message('<d1@mail>', 'Drafts', { direction: 'draft', messageId: 'AAMkDraft=' });
    const noId = message('<d2@mail>', 'Drafts', { direction: 'draft', messageId: '' });
    const log = ['AAMkDraft=', ''].map((id) => ({ at: AFTER, kind: 'draft-created', id }));

    expect(await run({ now: [draft, noId], log })).toEqual({ rows: ['new Drafts'], ownWrites: 1 });
  });
});
