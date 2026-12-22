import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createDiff } from './diff.ts';

// Four runs, one each day. The diff is the one of the last run: three snapshots are before it.
const [MONDAY, TUESDAY, WEDNESDAY] = ['2026-11-23T08-00-00Z', '2026-11-24T08-00-00Z', '2026-11-25T08-00-00Z'] as const;
const NOW = '2026-11-26T08:05:00.000Z';
const HOME = 'work/.auto-chef';
const STORE = `${HOME}/store`;
const COLLECT = 'work/collect.json';
const FACTS = `${HOME}/runs/2026-11-26T08-00-00Z/learn-facts.jsonl`;
const folderOf = (stamp: string): string => `${HOME}/learn/snapshots/${stamp}`;
const timeOf = (stamp: string): string => `${stamp.slice(0, 10)}T09:00:00.000Z`;

type Shot = Readonly<Record<string, unknown>> & { readonly id: string };
const shot = (id: string, fields: Readonly<Record<string, unknown>> = {}): Shot => ({
  id,
  internetMessageId: `<${id}@mail>`,
  subject: `Re: ${id}`,
  to: ['ann@example.com'],
  cc: [],
  text: 'Hello Ann,\nYes.',
  ...fields,
});
const fileOf = (id: string): string => `${Buffer.from(id.slice(-12)).toString('hex')}.json`;

const message = (id: string, fields: Partial<IndexedMessage> = {}): IndexedMessage => ({
  key: `<${id}@mail>`,
  utc: '2026-11-25T12:00:00Z',
  direction: 'sent',
  from: 'Owner',
  subject: `Re: ${id}`,
  folder: 'Sent Items',
  flag: '',
  categories: [],
  importance: 'normal',
  note: `Mailbox/${id}.md`,
  to: ['ann@example.com'],
  position: '1/1',
  ...fields,
});
const DRAFT = { direction: 'draft', folder: 'Drafts' } as const;

type Snapshots = Readonly<Record<string, ReadonlyArray<Shot>>>;
type Outcome = { readonly result: unknown; readonly facts: ReadonlyArray<string>; readonly removed: ReadonlyArray<ReadonlyArray<string>>; readonly closed: ReadonlyArray<string> };

// Runs the diff of the last run over these snapshots. `meta` replaces the meta file of a snapshot.
const run = async (snapshots: Snapshots, index: ReadonlyArray<IndexedMessage>, meta: Readonly<Record<string, string>> = {}): Promise<Outcome> => {
  const texts: Record<string, string> = { [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-11-26T08:00:00.000Z', sources: [], agentPlugins: [] }) };
  const folders: Record<string, ReadonlyArray<string>> = {};
  for (const [stamp, shots] of Object.entries(snapshots)) {
    const folder = folderOf(stamp);
    texts[`${folder}/meta.json`] = meta[stamp] ?? JSON.stringify({ signature: 'Owner', takenAt: timeOf(stamp) });
    folders[folder] = shots.map(({ id }) => fileOf(id));
    for (const one of shots) texts[`${folder}/${fileOf(one.id)}`] = JSON.stringify(one);
  }
  const entries = { [`${HOME}/learn/snapshots`]: Object.keys(snapshots).map((name) => ({ name, isFolder: true, modifiedAt: NOW })) };
  const files = createFilesFake({ texts, folders, entries });
  const messageTexts = Object.fromEntries(index.map((one) => [`${STORE}/${one.note}#1`, 'Hello Ann,\nYes, on Friday.']));
  const store = createStoreFake({ indexes: { [`${STORE}/Mailbox/_meta/messages.jsonl`]: index }, messageTexts });
  const diff = createDiff({ files, store, clock: createClockFake(NOW, 0), logger: createLoggerFake(), home: HOME, storeFolder: STORE });
  const result = await diff(COLLECT);
  const facts = (files.written[FACTS] ?? '')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as { readonly kind: string; readonly id: string; readonly removed: ReadonlyArray<string> });
  return {
    result,
    facts: facts.map(({ kind, id }) => `${kind} ${id}`),
    removed: facts.map((fact) => fact.removed),
    closed: Object.keys(files.written).filter((path) => path !== FACTS),
  };
};

describe('a draft that is still unsent when a later run writes its own snapshot', () => {
  it('diff finds it sent three runs later, against the text that the run proposed, and closes it', async () => {
    const { result, facts, removed, closed } = await run({ [MONDAY]: [shot('offer')], [TUESDAY]: [], [WEDNESDAY]: [shot('rates')] }, [message('offer'), message('rates', DRAFT)]);

    expect(result).toMatchObject({ ok: true, value: { snapshot: WEDNESDAY, facts: 2 } });
    expect(facts).toEqual(['draft-changed rates', 'draft-sent offer']);
    expect(removed).toEqual([['Yes.'], ['Yes.']]);
    expect(closed).toEqual([`${folderOf(MONDAY)}/${fileOf('offer')}`]);
  });

  it('a draft that two runs updated is one draft: the newest text counts, and each copy is closed', async () => {
    const newest = shot('offer', { text: 'Hello Ann,\nYes, on Friday.' });
    const { facts, closed } = await run({ [MONDAY]: [shot('offer')], [TUESDAY]: [newest], [WEDNESDAY]: [] }, [message('offer')]);

    expect(facts).toEqual(['draft-sent-as-drafted offer']);
    expect(closed).toEqual([`${folderOf(TUESDAY)}/${fileOf('offer')}`, `${folderOf(MONDAY)}/${fileOf('offer')}`]);
  });

  it('while it stays unsent, an older draft gives no fact: one edit of the owner does not count again in each run', async () => {
    const { facts, closed } = await run({ [MONDAY]: [shot('offer')], [WEDNESDAY]: [] }, [message('offer', DRAFT)]);

    expect([facts, closed]).toEqual([[], []]);
  });

  it('a draft that an earlier run closed gives no fact again, also when an older copy of it is open; a second diff of the same run gives the same facts', async () => {
    const closedBefore = shot('offer', { closedAt: '2026-11-25T08:05:00.000Z' });
    const closedNow = shot('rates', { closedAt: '2026-11-26T08:02:00.000Z' });
    const { facts } = await run({ [MONDAY]: [shot('offer')], [TUESDAY]: [closedBefore], [WEDNESDAY]: [closedNow] }, [message('offer'), message('rates')]);

    expect(facts).toEqual(['draft-sent rates']);
  });

  it('two drafts of two runs with the same subject and recipients give no sure match, one time for the older one', async () => {
    const twin = { subject: 'Weekly report' };
    const { facts, closed } = await run({ [MONDAY]: [shot('week-1', twin)], [WEDNESDAY]: [shot('week-2', twin)] }, [message('other', { subject: 'Weekly report' })]);

    expect(facts).toEqual(['no-sure-match week-2', 'no-sure-match week-1']);
    expect(closed).toEqual([`${folderOf(MONDAY)}/${fileOf('week-1')}`]);
  });
});

describe('a snapshot with no readable time', () => {
  it('diff refuses the last snapshot: with no time, a draft with no match would count as deleted, which means "no answer wanted"', async () => {
    for (const text of ['not json', '{"signature":"Owner"}', '{"signature":"Owner","takenAt":"soon"}']) {
      const { result, facts, closed } = await run({ [WEDNESDAY]: [shot('offer')] }, [], { [WEDNESDAY]: text });

      expect(result).toEqual({
        ok: false,
        error: { step: 'readSnapshot', cause: 'invalid-snapshot', message: `no time in ${folderOf(WEDNESDAY)}/meta.json: a draft with no match would count as deleted` },
      });
      expect([facts, closed]).toEqual([[], []]);
    }
  });

  it('an older snapshot with no time is left out, and the others are compared', async () => {
    const { facts } = await run({ [MONDAY]: [shot('offer')], [TUESDAY]: [shot('rates')], [WEDNESDAY]: [] }, [message('rates')], { [MONDAY]: 'not json' });

    expect(facts).toEqual(['draft-sent rates']);
  });
});
