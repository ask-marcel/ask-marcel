import { describe, expect, it } from 'bun:test';
import type { IndexedMessage, Recipient } from '../domain/message-index.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createDiff } from './diff.ts';

const [HOME, STORE, COLLECT] = ['work/home', 'work/store', 'work/collect.json'];
const SNAPSHOTS = `${HOME}/learn/snapshots`;
const [LAST, OLDER] = ['2026-12-20T07-00-00Z', '2026-12-19T07-00-00Z'];
const FACTS = `${HOME}/runs/2026-12-21T07-00-00Z/learn-facts.jsonl`;
const NOW = '2026-12-21T07:05:00.000Z';
const ANN: Recipient = { field: 'to', address: 'ann@example.com', name: 'Ann Example' };
const BEN: Recipient = { field: 'cc', address: 'ben@example.com', name: 'Ben Example' };

const message = (id: string, direction: IndexedMessage['direction']): IndexedMessage => ({
  key: `<${id}@mail>`,
  utc: '2026-12-20T09:00:00Z',
  direction,
  from: 'Owner',
  subject: id,
  folder: direction === 'sent' ? 'Sent Items' : 'Drafts',
  flag: '',
  categories: [],
  importance: 'normal',
  note: `${id}.md`,
  to: [ANN.address],
  recipients: [ANN, BEN],
  position: '1/1',
});

// The drafts of each snapshot were to Ann, with no Cc. Ben is in Cc now.
type Seed = { readonly drafts: Readonly<Record<string, ReadonlyArray<string>>>; readonly index: ReadonlyArray<IndexedMessage>; readonly texts: Readonly<Record<string, string>> };
type Ran = { readonly facts: ReadonlyArray<string>; readonly count: number; readonly closed: number };
const run = async ({ drafts, index, texts }: Seed): Promise<Ran> => {
  const seed: Record<string, string> = { [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-12-21T07:00:00.000Z', sources: [], agentPlugins: [] }) };
  const folders: Record<string, ReadonlyArray<string>> = {};
  for (const [stamp, ids] of Object.entries(drafts)) {
    const folder = `${SNAPSHOTS}/${stamp}`;
    seed[`${folder}/meta.json`] = JSON.stringify({ signature: 'Owner Name', takenAt: `${stamp.slice(0, 10)}T08:00:00.000Z` });
    folders[folder] = ids.map((_id, at) => `a${at}.json`);
    for (const [at, id] of ids.entries())
      seed[`${folder}/a${at}.json`] = JSON.stringify({ id, internetMessageId: `<${id}@mail>`, subject: id, to: [ANN.address], cc: [], text: 'Hello' });
  }
  const files = createFilesFake({ texts: seed, folders, entries: { [SNAPSHOTS]: Object.keys(drafts).map((name) => ({ name, isFolder: true, modifiedAt: NOW })) } });
  const messageTexts = Object.fromEntries(Object.entries(texts).map(([id, text]) => [`${STORE}/${id}.md#1`, text]));
  const store = createStoreFake({ indexes: { [`${STORE}/Mailbox/_meta/messages.jsonl`]: index }, messageTexts });
  const result = await createDiff({ files, store, clock: createClockFake(NOW, 0), logger: createLoggerFake(), home: HOME, storeFolder: STORE })(COLLECT);
  const facts = (files.written[FACTS] ?? '').split('\n').flatMap((line) => (line === '' ? [] : [JSON.parse(line) as { kind: string; id: string; added: ReadonlyArray<unknown> }]));
  return {
    facts: facts.map((fact) => `${fact.kind} ${fact.id} ${JSON.stringify(fact.added)}`),
    count: result.ok ? result.value.facts : -1,
    closed: Object.values(files.written).filter((text) => text.includes('closedAt')).length,
  };
};
const BEN_ADDED = JSON.stringify([{ address: BEN.address, name: BEN.name, field: 'cc' }]);

describe('diff and the recipients of a draft', () => {
  it('a changed recipient is a fact of its own, beside the fact of the text, and does not close an unsent draft', async () => {
    const index = [message('kept', 'draft'), message('edited', 'draft'), message('sent', 'sent')];
    const ran = await run({ drafts: { [LAST]: ['kept', 'edited', 'sent'] }, index, texts: { kept: 'Hello', edited: 'Bye', sent: 'Hello' } });

    expect(ran).toEqual({
      facts: [
        `draft-recipients kept ${BEN_ADDED}`,
        'draft-changed edited ["Bye"]',
        `draft-recipients edited ${BEN_ADDED}`,
        'draft-sent-as-drafted sent []',
        `draft-recipients sent ${BEN_ADDED}`,
      ],
      count: 5,
      closed: 1,
    });
  });

  it('a draft of an older run gives the fact when it is sent, and none while it is unsent or its note cannot be read', async () => {
    const index = [message('kept', 'draft'), message('sent', 'sent'), message('unread', 'sent')];
    const ran = await run({ drafts: { [LAST]: [], [OLDER]: ['kept', 'sent', 'unread'] }, index, texts: { kept: 'Hello', sent: 'Hello' } });

    expect(ran).toEqual({ facts: ['draft-sent-as-drafted sent []', `draft-recipients sent ${BEN_ADDED}`], count: 2, closed: 1 });
  });
});
