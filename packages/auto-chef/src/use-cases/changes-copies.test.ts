import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createChanges } from './changes.ts';

const HOME = 'work/.auto-chef';
const STORE = `${HOME}/store`;
const NOW = '2026-12-22T08:05:00.000Z';
const CURSOR = '2026-12-21T08:00:00.000Z';
const SNAPSHOT = 'state/messages-2026-12-21T08-00-00Z.jsonl';
const COLLECT = 'work/collect.json';
const CHANGES = `${HOME}/runs/2026-12-22T08-00-00Z/changes.jsonl`;

const message = (folder: string): IndexedMessage => ({
  key: '<n1@mail>',
  messageId: `id in ${folder}`,
  utc: '2026-12-20T09:00:00Z',
  direction: 'sent',
  from: 'Ann Example',
  subject: 'Note',
  folder,
  flag: '',
  categories: [],
  importance: 'normal',
  note: 'Mailbox/note.md',
  to: [],
  position: '1/1',
});

type Seed = {
  readonly before?: ReadonlyArray<IndexedMessage>;
  readonly now?: ReadonlyArray<IndexedMessage>;
};

// One line for each change that `changes` gives.
const run = async ({ before = [], now = [] }: Seed): Promise<{ readonly rows: ReadonlyArray<string> }> => {
  const texts = {
    [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-12-22T08:00:00.000Z', sources: [], agentPlugins: [] }),
    [`${HOME}/state.json`]: JSON.stringify({ cursor: CURSOR, snapshot: SNAPSHOT }),
  };
  const files = createFilesFake({ texts });
  const store = createStoreFake({ indexes: { [`${HOME}/${SNAPSHOT}`]: before, [`${STORE}/Mailbox/_meta/messages.jsonl`]: now } });
  const places = { home: HOME, storeFolder: STORE, workspace: 'work', marker: `${HOME}/store-sync.json` };
  const changes = createChanges({ files, store, clock: createClockFake(NOW, 0), logger: createLoggerFake(), plugins: [], accounted: [], ...places });
  const found = await changes(COLLECT);
  const rows = (files.written[CHANGES] ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as { readonly kind: string; readonly folder: string; readonly changes?: ReadonlyArray<{ readonly before: string }> });
  const named = rows.map(({ kind, folder, changes: fields }) => [kind, ...(fields ?? []).map((field) => `${field.before} ->`), folder].join(' '));
  // A run that stops gives no rows, which must never pass for "no change".
  return { rows: found.ok ? named : [found.error.message] };
};

describe('a mail with two copies: the owner wrote to himself, or to a list that he is on', () => {
  const [sent, inbox] = [message('Sent Items'), message('Inbox')];

  it('with nothing changed, no copy is a change, whatever the order of the copies', async () => {
    expect(await run({ before: [sent, inbox], now: [sent, inbox] })).toMatchObject({ rows: [] });
    expect(await run({ before: [sent, inbox], now: [inbox, sent] })).toMatchObject({ rows: [] });
  });

  it('a move of one copy is one change, from its own folder', async () => {
    expect(await run({ before: [sent, inbox], now: [message('Archive'), sent] })).toMatchObject({ rows: ['changed Inbox -> Archive'] });
  });

  it('a copy that comes later is new, and a copy that goes is a removal of that copy only', async () => {
    expect(await run({ before: [sent], now: [sent, inbox] })).toMatchObject({ rows: ['new Inbox'] });
    expect(await run({ before: [sent, inbox], now: [sent] })).toMatchObject({ rows: ['removed Inbox'] });
  });
});
