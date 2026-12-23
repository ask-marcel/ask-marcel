import { describe, expect, it } from 'bun:test';
import type { IndexedMessage } from '../domain/message-index.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { LoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import type { Diff } from './diff.ts';
import { createDiff } from './diff.ts';

const NOW = '2026-11-30T08:05:00.000Z';
const HOME = 'work/.auto-chef';
const STORE = 'work/.auto-chef/store';
const INDEX = `${STORE}/Mailbox/_meta/messages.jsonl`;
const COLLECT = 'work/collect-output.json';
const COLLECT_TEXT = JSON.stringify({ ok: true, startedAt: '2026-11-30T07:55:00.000Z', sources: [], agentPlugins: [] });
const SNAPSHOTS = `${HOME}/learn/snapshots`;
const LAST = `${SNAPSHOTS}/2026-11-29T07-50-00Z`;
const FACTS = `${HOME}/runs/2026-11-30T07-55-00Z/learn-facts.jsonl`;
const TAKEN = '2026-11-29T09:00:00.000Z';
const SIGNATURE = 'Owner Name | Head of IT\nHead of IT';

type Shot = { id: string; internetMessageId: string; subject: string; to: string[]; cc: string[]; text: string };

const shot = (id: string, fields: Partial<Shot> = {}): Shot => ({
  id,
  internetMessageId: `<${id}@mail>`,
  subject: `Re: Subject ${id}`,
  to: ['s.lee@example.com'],
  cc: [],
  text: 'Hello Sam,\nThe booking works again since 10:00.\nThanks',
  ...fields,
});
const fileOf = (id: string): string => `${Buffer.from(id.slice(-12)).toString('hex')}.json`;

const message = (key: string, fields: Partial<IndexedMessage> = {}): IndexedMessage => ({
  key,
  utc: '2026-11-29T10:00:00Z',
  direction: 'draft',
  from: 'Owner',
  subject: 'Re: Subject',
  folder: 'Drafts',
  flag: '',
  categories: [],
  importance: 'normal',
  note: `Mailbox/threads/${key}/${key}.md`,
  to: ['s.lee@example.com'],
  position: '2/2',
  ...fields,
});

type Seed = {
  readonly shots: ReadonlyArray<Shot>;
  // With no moves, the snapshot has no moves file.
  readonly moves?: ReadonlyArray<unknown>;
  // With no index, the store has no message index.
  readonly index?: ReadonlyArray<IndexedMessage>;
  readonly texts?: Readonly<Record<string, string>>;
  readonly failures?: Pick<FilesFakeSeed, 'failWriteAt' | 'failEntriesAt'>;
};
type Ran = { readonly result: Awaited<ReturnType<Diff>>; readonly written: Readonly<Record<string, string>>; readonly facts: ReadonlyArray<unknown>; readonly logger: LoggerFake };

// Beside the draft files, the folder holds files that are not draft files: they must be left out.
const decoys = (shots: ReadonlyArray<Shot>): Record<string, string> => {
  if (shots.length === 0) return {};
  const [first] = shots as [Shot, ...Shot[]];
  const text = JSON.stringify({ ...first, text: 'Not a draft of the run.' });
  return { [`old-${fileOf(first.id)}`]: text, [`${fileOf(first.id)}.bak`]: text, 'ffff.json': 'not json' };
};

const run = async (seed: Seed): Promise<Ran> => {
  const texts: Record<string, string> = { [COLLECT]: COLLECT_TEXT, [`${LAST}/meta.json`]: JSON.stringify({ signature: 'Owner Name', takenAt: TAKEN }) };
  if (seed.moves !== undefined) texts[`${LAST}/moves.json`] = JSON.stringify(seed.moves);
  for (const one of seed.shots) texts[`${LAST}/${fileOf(one.id)}`] = JSON.stringify(one);
  const others = Object.entries(decoys(seed.shots));
  for (const [name, text] of others) texts[`${LAST}/${name}`] = text;
  const files = createFilesFake({
    texts,
    entries: {
      [SNAPSHOTS]: [
        { name: '2026-11-29T07-50-00Z', isFolder: true, modifiedAt: NOW },
        { name: '2026-11-30T07-55-00Z', isFolder: true, modifiedAt: NOW },
        { name: '2026-11-28T07-50-00Z', isFolder: true, modifiedAt: NOW },
        { name: '2026-11-27T07-50-00Z', isFolder: true, modifiedAt: NOW },
        { name: 'notes.md', isFolder: false, modifiedAt: NOW },
      ],
    },
    folders: { [LAST]: [...seed.shots.map((one) => fileOf(one.id)), ...Object.keys(decoys(seed.shots)), 'moves.json', 'meta.json'] },
    ...seed.failures,
  });
  const store = createStoreFake({ indexes: seed.index === undefined ? {} : { [INDEX]: seed.index }, messageTexts: seed.texts ?? {} });
  const logger = createLoggerFake();
  const diff = createDiff({ files, store, clock: createClockFake(NOW, 0), logger, home: HOME, storeFolder: STORE });
  const result = await diff(COLLECT);
  const facts = (files.written[FACTS] ?? '').split('\n').flatMap((line) => (line === '' ? [] : [JSON.parse(line) as unknown]));
  return { result, written: files.written, facts, logger };
};
const textAt = (key: string): string => `${STORE}/Mailbox/threads/${key}/${key}.md#2`;
const summary = (facts: number): Awaited<ReturnType<Diff>> => ({ ok: true, value: { snapshot: '2026-11-29T07-50-00Z', facts, factsFile: FACTS } });
const closed = (one: Shot): string => `${JSON.stringify({ ...one, closedAt: NOW }, undefined, 2)}\n`;

describe('comparing what the run proposed with what the owner did', () => {
  it('diff reports a draft that is still unsent and that the owner changed, with the lines removed and added, and not the signature', async () => {
    const changed = shot('AAMk-draft-0001');
    const same = shot('AAMk-draft-0002');
    const index = [
      message('<AAMk-draft-0001@mail>', { direction: 'received', folder: 'Inbox', position: '1/2' }),
      message('<AAMk-draft-0001@mail>'),
      message('<AAMk-draft-0002@mail>'),
    ];
    const texts = {
      [textAt('<AAMk-draft-0001@mail>')]: `Hello Sam,\n\n  The booking works again since 10:00, after the fix.\nThanks\n\n${SIGNATURE}`,
      [textAt('<AAMk-draft-0002@mail>')]: `Hello Sam,\nThe booking works again since 10:00.\nThanks\n${SIGNATURE}`,
    };

    const { result, facts, written, logger } = await run({ shots: [changed, same], index, texts });

    expect(result).toEqual(summary(1));
    expect(Object.keys(written)).toEqual([FACTS]);
    expect(logger.calls).toEqual([{ level: 'info', event: 'learn.diff', meta: { facts: 1 } }]);
    expect(facts).toEqual([
      {
        kind: 'draft-changed',
        id: 'AAMk-draft-0001',
        subject: 'Re: Subject AAMk-draft-0001',
        removed: ['The booking works again since 10:00.'],
        added: ['The booking works again since 10:00, after the fix.'],
      },
    ]);

    const firstRun = await run({ shots: [], index: [] });
    const none = createFilesFake({ texts: { [COLLECT]: COLLECT_TEXT } });
    const noSnapshot = await createDiff({ files: none, store: createStoreFake(), clock: createClockFake(NOW, 0), logger: createLoggerFake(), home: HOME, storeFolder: STORE })(
      COLLECT
    );

    expect(firstRun.result).toEqual(summary(0));
    expect(noSnapshot).toEqual({ ok: true, value: { snapshot: null, facts: 0, factsFile: FACTS } });
    expect(none.written).toEqual({ [FACTS]: '' });
  });

  it('diff reports a draft that is now a sent message as sent, with the lines removed and added against the sent text, or as sent as drafted', async () => {
    const edited = shot('AAMk-draft-0001');
    const asDrafted = shot('AAMk-draft-0002');
    const index = [
      message('<AAMk-draft-0001@mail>', { direction: 'sent', folder: 'Sent Items' }),
      message('<AAMk-draft-0002@mail>', { direction: 'received', folder: 'Inbox', position: '3/3' }),
      message('<AAMk-draft-0002@mail>', { direction: 'sent', folder: 'Sent Items' }),
    ];
    const texts = {
      [textAt('<AAMk-draft-0001@mail>')]: `Hello Sam,\nThe booking works again.\nThanks\n${SIGNATURE}`,
      [textAt('<AAMk-draft-0002@mail>')]: `Hello Sam,\nThe booking works again since 10:00.\nThanks\n${SIGNATURE}`,
    };

    const { result, facts, written } = await run({ shots: [edited, asDrafted], index, texts });

    expect(result).toEqual(summary(2));
    expect(facts).toEqual([
      { kind: 'draft-sent', id: 'AAMk-draft-0001', subject: 'Re: Subject AAMk-draft-0001', removed: ['The booking works again since 10:00.'], added: ['The booking works again.'] },
      { kind: 'draft-sent-as-drafted', id: 'AAMk-draft-0002', subject: 'Re: Subject AAMk-draft-0002', removed: [], added: [] },
    ]);
    expect(written[`${LAST}/${fileOf('AAMk-draft-0001')}`]).toBe(closed(edited));
    expect(written[`${LAST}/${fileOf('AAMk-draft-0002')}`]).toBe(closed(asDrafted));
  });

  it('diff reports a draft that is in Deleted Items as deleted, and a draft that is no longer in the index as missing', async () => {
    const binned = shot('AAMk-draft-0001');
    const gone = shot('AAMk-draft-0002');

    const { result, facts, written } = await run({ shots: [binned, gone], index: [message('<AAMk-draft-0001@mail>', { folder: 'Deleted Items' })] });

    expect(result).toEqual(summary(2));
    expect(facts).toEqual([
      { kind: 'draft-deleted', id: 'AAMk-draft-0001', subject: 'Re: Subject AAMk-draft-0001', removed: [], added: [] },
      { kind: 'draft-missing', id: 'AAMk-draft-0002', subject: 'Re: Subject AAMk-draft-0002', removed: [], added: [] },
    ]);
    expect(Object.keys(written).toSorted((left, right) => left.localeCompare(right))).toEqual(
      [FACTS, `${LAST}/${fileOf('AAMk-draft-0001')}`].toSorted((left, right) => left.localeCompare(right))
    );
  });

  it('when two drafts have the same subject, diff also compares the recipients, and it reports no sure match when they are also the same', async () => {
    const toSam = shot('AAMk-draft-0003', { subject: 'Re: Rates', internetMessageId: '<x3@mail>' });
    const toRobin = shot('AAMk-draft-0004', { subject: 'Re: Rates', internetMessageId: '<x4@mail>', to: ['r.moss@example.com'] });
    const twinA = shot('AAMk-draft-0005', { subject: 'Re: Roadmap', internetMessageId: '<x5@mail>' });
    const twinB = shot('AAMk-draft-0006', { subject: 'Re: Roadmap', internetMessageId: '<x6@mail>' });
    // A draft with no twin is found by its subject alone, whatever its recipients.
    const alone = shot('AAMk-draft-0007', { subject: 'Re: Fair', internetMessageId: '<x7@mail>' });
    const index = [
      message('<r4@mail>', { direction: 'received', subject: 'Re: Rates', to: ['r.moss@example.com'], utc: '2026-11-29T10:00:00Z' }),
      message('<s9@mail>', { direction: 'sent', subject: 'Re: Rates', to: ['s.lee@example.com', 'p.green@example.com'], utc: '2026-11-29T10:30:00Z' }),
      message('<s4@mail>', { direction: 'sent', subject: 'Re: Rates', to: ['r.moss@example.com'], utc: TAKEN }),
      message('<s0@mail>', { direction: 'sent', subject: 'Re: Rates', to: ['s.lee@example.com'], utc: '2026-11-29T08:59:59Z' }),
      message('<s5@mail>', { direction: 'sent', subject: 'Re: Roadmap', utc: '2026-11-29T12:00:00Z' }),
      message('<s7@mail>', { direction: 'sent', subject: 'Re: Fair', to: ['c.hill@example.com'], utc: '2026-11-29T13:00:00Z' }),
    ];
    const sameText = `Hello Sam,\nThe booking works again since 10:00.\nThanks\n${SIGNATURE}`;
    const texts = { [textAt('<s4@mail>')]: sameText, [textAt('<s7@mail>')]: sameText };

    const { facts } = await run({ shots: [toSam, toRobin, twinA, twinB, alone], index, texts });

    expect(facts).toEqual([
      { kind: 'draft-missing', id: 'AAMk-draft-0003', subject: 'Re: Rates', removed: [], added: [] },
      { kind: 'draft-sent-as-drafted', id: 'AAMk-draft-0004', subject: 'Re: Rates', removed: [], added: [] },
      { kind: 'no-sure-match', id: 'AAMk-draft-0005', subject: 'Re: Roadmap', removed: [], added: [] },
      { kind: 'no-sure-match', id: 'AAMk-draft-0006', subject: 'Re: Roadmap', removed: [], added: [] },
      { kind: 'draft-sent-as-drafted', id: 'AAMk-draft-0007', subject: 'Re: Fair', removed: [], added: [] },
    ]);
  });

  it('diff reports each proposed mail move whose message is now in a different folder than the proposed folder', async () => {
    const moves = [
      { key: '<m1@mail>', subject: 'Invoice 88', folder: 'Finance' },
      { key: '<m2@mail>', subject: 'Rates 2027', folder: 'Archive' },
      { key: '<m3@mail>', subject: 'Gone', folder: 'Archive' },
    ];
    const index = [message('<m1@mail>', { direction: 'received', folder: 'Finance' }), message('<m2@mail>', { direction: 'received', folder: 'Inbox' })];

    const { result, facts } = await run({ shots: [], moves, index });

    expect(result).toEqual(summary(1));
    expect(facts).toEqual([{ kind: 'move-changed', key: '<m2@mail>', subject: 'Rates 2027', proposed: 'Archive', now: 'Inbox' }]);
  });

  it('when a file that diff needs cannot be read or written, diff stops with the file error and writes nothing more', async () => {
    const sent = shot('AAMk-draft-0001');
    const index = [message('<AAMk-draft-0001@mail>', { direction: 'sent', folder: 'Sent Items' })];

    const noIndex = await run({ shots: [sent] });

    expect(noIndex.result).toEqual({ ok: false, error: { step: 'readMessageIndex', cause: 'not-found', message: `no message index in the store (no such path: ${INDEX})` } });
    expect(noIndex.written).toEqual({});

    const noText = await run({ shots: [sent], index });

    expect(noText.result).toEqual({
      ok: false,
      error: { step: 'readMessage', cause: 'not-found', message: `no message 2 in ${STORE}/Mailbox/threads/<AAMk-draft-0001@mail>/<AAMk-draft-0001@mail>.md` },
    });
    expect(noText.written).toEqual({});

    const noFacts = await run({ shots: [], index: [], failures: { failWriteAt: [FACTS] } });

    expect(noFacts.result).toEqual({ ok: false, error: { step: 'writeFacts', cause: 'write-failed', message: `cannot write ${FACTS}` } });
    expect(noFacts.logger.calls).toEqual([]);

    const noFolder = await run({ shots: [], index: [], failures: { failEntriesAt: [SNAPSHOTS] } });

    expect(noFolder.result).toEqual({ ok: false, error: { step: 'readSnapshot', cause: 'read-failed', message: `cannot list ${SNAPSHOTS}` } });
  });
});
