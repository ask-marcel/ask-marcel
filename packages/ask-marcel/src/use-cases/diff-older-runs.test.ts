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
type Outcome = {
  readonly result: unknown;
  readonly facts: ReadonlyArray<string>;
  readonly removed: ReadonlyArray<ReadonlyArray<string>>;
  readonly closed: ReadonlyArray<string>;
  readonly written: ReadonlyArray<string>;
};

// Runs the diff of the last run over these snapshots. `meta` replaces the meta file of a snapshot.
// `unread`: the keys of the messages whose note cannot be read. `prune`: the size limit of the store, in days.
type Setup = { readonly meta?: Readonly<Record<string, string>>; readonly unread?: ReadonlyArray<string>; readonly prune?: number };
const run = async (snapshots: Snapshots, index: ReadonlyArray<IndexedMessage>, { meta = {}, unread = [], prune }: Setup = {}): Promise<Outcome> => {
  const texts: Record<string, string> = {
    ...(prune !== undefined && { [`${HOME}/store-prune.json`]: JSON.stringify({ days: prune }) }),
    [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-11-26T08:00:00.000Z', sources: [], agentPlugins: [] }),
  };
  const folders: Record<string, ReadonlyArray<string>> = {};
  for (const [stamp, shots] of Object.entries(snapshots)) {
    const folder = folderOf(stamp);
    texts[`${folder}/meta.json`] = meta[stamp] ?? JSON.stringify({ signature: 'Owner', takenAt: timeOf(stamp) });
    folders[folder] = shots.map(({ id }) => fileOf(id));
    for (const one of shots) texts[`${folder}/${fileOf(one.id)}`] = JSON.stringify(one);
  }
  const entries = { [`${HOME}/learn/snapshots`]: Object.keys(snapshots).map((name) => ({ name, isFolder: true, modifiedAt: NOW })) };
  const files = createFilesFake({ texts, folders, entries });
  const messageTexts = Object.fromEntries(index.filter((one) => !unread.includes(one.key)).map((one) => [`${STORE}/${one.note}#1`, 'Hello Ann,\nYes, on Friday.']));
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
    written: Object.entries(files.written).flatMap(([path, text]) => (path === FACTS ? [] : text)),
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

describe('a draft that the store does not have', () => {
  it('diff reports it as missing until a run after the last snapshot has looked, marks it one time, and never closes it', async () => {
    const [fresh, older, marked] = [shot('fresh'), shot('older'), shot('marked', { missingAt: '2026-11-25T08:05:00.000Z' })];
    const { facts, closed, written } = await run({ [MONDAY]: [older], [TUESDAY]: [marked], [WEDNESDAY]: [fresh] }, []);

    expect(facts).toEqual(['draft-missing fresh', 'draft-missing older']);
    expect(closed).toEqual([`${folderOf(MONDAY)}/${fileOf('older')}`]);
    expect(written.map((text) => JSON.parse(text) as unknown)).toEqual([{ ...older, missingAt: NOW }]);
  });

  it('a draft that was missing is still followed: when it is back and sent, or in Deleted Items, diff gives that fact', async () => {
    const missingAt = '2026-11-25T08:05:00.000Z';
    const shots = [shot('offer', { missingAt }), shot('rates', { missingAt })];
    const { facts, closed } = await run({ [MONDAY]: shots, [WEDNESDAY]: [] }, [message('offer'), message('rates', { ...DRAFT, folder: 'Deleted Items' })]);

    expect(facts).toEqual(['draft-sent offer', 'draft-deleted rates']);
    expect(closed).toHaveLength(2);
  });

  it('a second diff of the same run gives the same facts, and a time that cannot be read is no mark', async () => {
    const [now, unread] = [shot('now', { missingAt: '2026-11-26T08:02:00.000Z' }), shot('unread', { missingAt: 5 })];
    const { facts } = await run({ [MONDAY]: [now, unread], [WEDNESDAY]: [] }, []);

    expect(facts).toEqual(['draft-missing now', 'draft-missing unread']);
  });
});

// The facts of an older draft "offer", when the store has one sent mail with its subject and another key.
const factsAfter = async (sent: Partial<IndexedMessage>): Promise<ReadonlyArray<string>> => {
  const { facts } = await run({ [MONDAY]: [shot('offer')], [WEDNESDAY]: [] }, [message('new', { subject: 'Re: offer', ...sent })]);
  return facts;
};

describe('an older draft that diff cannot compare', () => {
  const twoDays = { prune: 2 };

  it('with a size limit of the store, a missing draft from before the limit is not known: no fact, named one time, still followed', async () => {
    const marked = shot('marked', { missingAt: '2026-11-25T08:05:00.000Z' });
    const { result, facts, closed, written } = await run({ [MONDAY]: [shot('offer'), marked], [WEDNESDAY]: [] }, [], twoDays);

    expect(result).toMatchObject({ ok: true, value: { facts: 0, notCompared: [{ id: 'offer', subject: 'Re: offer', why: 'pruned' }] } });
    expect(facts).toEqual([]);
    expect(closed).toEqual([`${folderOf(MONDAY)}/${fileOf('offer')}`]);
    expect(written.map((text) => JSON.parse(text) as unknown)).toEqual([{ ...shot('offer'), missingAt: NOW }]);
  });

  it('a missing draft from after the limit is missing, and one from before the limit that is there is compared as always', async () => {
    const { result, facts } = await run({ [MONDAY]: [shot('offer')], [WEDNESDAY]: [shot('rates')] }, [message('offer')], twoDays);

    expect(facts).toEqual(['draft-missing rates', 'draft-sent offer']);
    expect(result).not.toHaveProperty('value.notCompared');
  });

  it('the draft of the last run is not known either, and it gets no mark before a second look', async () => {
    const { result, closed } = await run({ [MONDAY]: [shot('offer')] }, [], twoDays);

    expect(result).toMatchObject({ value: { facts: 0, notCompared: [{ id: 'offer', why: 'pruned' }] } });
    expect(closed).toEqual([]);
  });

  it('a sent mail whose note cannot be read is passed over and named, and the other drafts get their facts', async () => {
    const { result, facts, closed } = await run({ [MONDAY]: [shot('offer'), shot('rates')], [WEDNESDAY]: [] }, [message('offer'), message('rates')], { unread: ['<offer@mail>'] });

    expect(result).toMatchObject({ ok: true, value: { facts: 1, notCompared: [{ id: 'offer', subject: 'Re: offer', why: 'unread' }] } });
    expect([facts, closed]).toEqual([['draft-sent rates'], [`${folderOf(MONDAY)}/${fileOf('rates')}`]]);
  });

  it('with no key in the store, only a sent mail of the next 7 days to the same recipients is an older draft', async () => {
    const [inTime, late] = ['2026-11-30T09:00:00.000Z', '2026-11-30T09:00:00.001Z'];

    expect(await factsAfter({ utc: inTime })).toEqual(['draft-sent offer']);
    expect(await factsAfter({ utc: late })).toEqual(['draft-missing offer']);
    expect(await factsAfter({ to: ['carl@example.com'] })).toEqual(['draft-missing offer']);
  });
});

describe('a snapshot with no readable time', () => {
  it('diff refuses the last snapshot: with no time, a draft that the owner sent would count as missing', async () => {
    for (const text of ['not json', '{"signature":"Owner"}', '{"signature":"Owner","takenAt":"soon"}']) {
      const { result, facts, closed } = await run({ [WEDNESDAY]: [shot('offer')] }, [], { meta: { [WEDNESDAY]: text } });

      expect(result).toEqual({
        ok: false,
        error: { step: 'readSnapshot', cause: 'invalid-snapshot', message: `no time in ${folderOf(WEDNESDAY)}/meta.json: a sent draft would count as missing` },
      });
      expect([facts, closed]).toEqual([[], []]);
    }
  });

  it('an older snapshot with no time is left out, and the others are compared', async () => {
    const { facts } = await run({ [MONDAY]: [shot('offer')], [TUESDAY]: [shot('rates')], [WEDNESDAY]: [] }, [message('rates')], { meta: { [MONDAY]: 'not json' } });

    expect(facts).toEqual(['draft-sent rates']);
  });
});
