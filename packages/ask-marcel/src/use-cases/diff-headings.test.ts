import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { ok } from '../domain/result.ts';
import { ownTextOf } from '../domain/thread-note.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createDiff } from './diff.ts';

const [HOME, STORE, COLLECT] = ['work/home', 'work/store', 'work/collect.json'];
const SNAPSHOTS = `${HOME}/learn/snapshots`;
const LAST = '2026-12-20T07-00-00Z';

// The mail of Sam has a heading in its text. The answer of the owner is the second message.
const NOTE = [
  '# Launch',
  '## 2026-12-20 09:00 — Sam Lee to Owner',
  'from s.lee@example.com · to owner@example.com · folder Inbox',
  'message_id `AAMk-1` · internet_message_id `<m1@mail.example.com>`',
  'Hello,',
  '## Budget',
  'The budget is 40.',
  '## 2026-12-20 10:00 — Owner to Sam Lee',
  'from owner@example.com · to s.lee@example.com · folder Sent Items',
  'message_id `AAMk-2` · internet_message_id `<m2@mail.example.com>`',
  'I agree.',
].join('\n\n');

const sent = (position: string): IndexedMessage => ({
  key: '<m2@mail.example.com>',
  messageId: 'AAMk-2',
  utc: '2026-12-20T10:00:00Z',
  direction: 'sent',
  from: 'Owner',
  subject: 'Launch',
  folder: 'Sent Items',
  flag: '',
  categories: [],
  importance: 'normal',
  note: 'launch.md',
  to: ['s.lee@example.com'],
  position,
});

const factsWith = async (message: IndexedMessage): Promise<ReadonlyArray<unknown>> => {
  const draft = { id: 'd', internetMessageId: message.key, subject: 'Launch', to: message.to, cc: [], text: 'I agree.' };
  const files = createFilesFake({
    texts: {
      [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-12-21T07:00:00.000Z', sources: [], agentPlugins: [] }),
      [`${SNAPSHOTS}/${LAST}/meta.json`]: JSON.stringify({ signature: 'Owner', takenAt: '2026-12-20T08:00:00.000Z' }),
      [`${SNAPSHOTS}/${LAST}/a.json`]: JSON.stringify(draft),
    },
    folders: { [`${SNAPSHOTS}/${LAST}`]: ['a.json'] },
    entries: { [SNAPSHOTS]: [{ name: LAST, isFolder: true, modifiedAt: '2026-12-20T08:00:00.000Z' }] },
  });
  const store = {
    ...createStoreFake({ indexes: { [`${STORE}/Mailbox/_meta/messages.jsonl`]: [message] } }),
    readMessageText: async (_note: string, position: number, messageId?: string) => ok(ownTextOf(NOTE, position, messageId) ?? 'no such message'),
  };
  await createDiff({ files, store, clock: createClockFake('2026-12-21T07:05:00.000Z', 0), logger: createLoggerFake(), home: HOME, storeFolder: STORE })(COLLECT);
  const facts = files.written[`${HOME}/runs/2026-12-21T07-00-00Z/learn-facts.jsonl`] ?? '';
  return facts.split('\n').flatMap((line) => (line === '' ? [] : [(JSON.parse(line) as { readonly kind: unknown }).kind]));
};

describe('diff and a mail with a heading in its text', () => {
  it('compares the draft with the answer of the owner, not with a part of the mail before it', async () => {
    expect(await factsWith(sent('2/2'))).toEqual(['draft-sent-as-drafted']);
  });

  it('finds the answer by its id when the position in the index is not the one in the note', async () => {
    expect(await factsWith(sent('1/2'))).toEqual(['draft-sent-as-drafted']);
  });
});
