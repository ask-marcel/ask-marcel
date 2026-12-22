import { describe, expect, it } from 'bun:test';
import type { RecordedItem } from '../domain/reading-account.ts';
import { jsonLines } from '../domain/reading-sources.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { ReadingCheck } from './reading-check.ts';
import { createReadingCheck } from './reading-check.ts';

const HOME = 'work/.auto-chef';
const COLLECT = 'work/collect.json';
const RUN = `${HOME}/runs/2026-12-18T07-00-00Z`;
const READING = `${RUN}/reading`;
const HEAD = JSON.stringify({ run: '2026-12-18T07-00-00Z', baseline: false, packs: 13, rules: [], until: '2026-12-18T07:10:00.000Z' });

const item = (index: number, more: Partial<RecordedItem> = {}): RecordedItem => ({
  id: `mail-${index}`,
  kind: 'mail',
  source: `Mailbox/threads/t${index}/t.md`,
  title: `Subject ${index}`,
  at: '2026-12-18T06:00:00Z',
  text: `Please review the offer number ${index} before Friday.`,
  attachments: [],
  marks: [],
  carried: null,
  runs: 0,
  state: 'to-read',
  rule: null,
  ...more,
});

const line = (index: number, more: Readonly<Record<string, unknown>> = {}): Readonly<Record<string, unknown>> => ({
  id: `mail-${index}`,
  read: true,
  verdict: 'action',
  reason: 'asks a review',
  quote: `the offer number ${index}`,
  ...more,
});

type SetUp = { readonly files: FilesFake; readonly check: ReadingCheck };

const setUp = (items: ReadonlyArray<RecordedItem>, receipts: Readonly<Record<string, ReadonlyArray<unknown>>>, more: FilesFakeSeed = {}): SetUp => {
  const texts = Object.fromEntries(Object.entries(receipts).map(([name, lines]) => [`${READING}/${name}`, jsonLines(lines)]));
  const files = createFilesFake({
    ...more,
    texts: {
      [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-12-18T07:00:00.000Z' }),
      [`${READING}/items.jsonl`]: jsonLines(items),
      [`${READING}/account.json`]: HEAD,
      ...texts,
      ...more.texts,
    },
    folders: { [READING]: ['items.jsonl', 'account.json', ...Object.keys(receipts)], ...more.folders },
  });
  return { files, check: createReadingCheck({ files, logger: createLoggerFake(), home: HOME }) };
};

describe('reading-check (4.3)', () => {
  it('4.3.1 13 packs with a correct line for each item: each item is read, and no retry pack', async () => {
    const items = Array.from({ length: 13 * 25 }, (_, index) => item(index));
    const receipts = Object.fromEntries(
      Array.from({ length: 13 }, (_, pack) => [
        `read-${String(pack + 1).padStart(2, '0')}.jsonl`,
        items.slice(pack * 25, pack * 25 + 25).map((_, index) => line(pack * 25 + index)),
      ])
    );
    const { check, files } = setUp(items, receipts);
    const summary = await check(COLLECT);

    expect(summary.ok && [summary.value.toRead, summary.value.read, summary.value.notRead, summary.value.retryPacks]).toEqual([325, 325, 0, []]);
    expect(JSON.parse(files.written[`${READING}/account.json`] ?? '{}').kinds).toEqual([{ kind: 'mail', new: 325, carriedIn: 0, read: 325, skipped: 0, resaves: 0, notRead: 0 }]);
  });

  it('4.3.2 a reader that stops after 15 of its 25 items: the 10 others are not read, and go one time to a retry pack', async () => {
    const items = Array.from({ length: 25 }, (_, index) => item(index));
    const { check, files } = setUp(items, { 'read-01.jsonl': items.slice(0, 15).map((_, index) => line(index)) });
    const summary = await check(COLLECT);
    const retry = files.written[`${READING}/pack-r01.md`] ?? '';

    expect(summary.ok && [summary.value.read, summary.value.notRead, summary.value.retryPacks]).toEqual([15, 10, [`${READING}/pack-r01.md`]]);
    expect([retry.includes('## mail-15 '), retry.includes('## mail-14 '), retry.includes('`read-r01.jsonl`')]).toEqual([true, false, true]);
  });

  it('4.3.2 the second check counts the retry receipt, writes no new retry pack, and the items still not read stay not read', async () => {
    const items = Array.from({ length: 25 }, (_, index) => item(index));
    const { check, files } = setUp(
      items,
      { 'read-01.jsonl': items.slice(0, 15).map((_, index) => line(index)), 'read-r01.jsonl': [5, 6, 7, 8, 9].map((offset) => line(15 + offset)) },
      { folders: { [READING]: ['items.jsonl', 'account.json', 'read-01.jsonl', 'pack-r01.md', 'read-r01.jsonl'] } }
    );
    const summary = await check(COLLECT);

    expect(summary.ok && [summary.value.read, summary.value.notRead, summary.value.retryPacks]).toEqual([20, 5, []]);
    expect(files.written[`${READING}/verdicts.md`]).toContain('- mail-15 | mail | Subject 15 | no receipt line for the item | Mailbox/threads/t15/t.md');
  });

  it('4.3.3 a wrong quote makes the item not read, and the account names the cause', async () => {
    const { check, files } = setUp([item(1)], { 'read-01.jsonl': [line(1, { quote: 'please sign the contract' })] });
    await check(COLLECT);

    expect(JSON.parse(files.written[`${READING}/account.json`] ?? '{}').notRead).toEqual([
      { id: 'mail-1', kind: 'mail', title: 'Subject 1', source: 'Mailbox/threads/t1/t.md', cause: 'the item: the quote is not in the text of the item', runs: 1 },
    ]);
  });

  it('4.1.13 an item in 3 parts counts as read only when the 3 parts are read', async () => {
    const text = Array.from({ length: 3 }, (_, part) => Array.from({ length: 6000 }, () => `part${part}`).join(' ')).join('\n\n');
    const big = item(1, { text });
    const two = [1, 2].map((part) => ({ id: 'mail-1', part, read: true, verdict: 'fyi', reason: 'r', quote: `part${part - 1} part${part - 1} part${part - 1}` }));
    const three = [...two, { id: 'mail-1', part: 3, read: true, verdict: 'fyi', reason: 'r', quote: 'part2 part2 part2' }];

    const first = await setUp([big], { 'read-01.jsonl': two }).check(COLLECT);
    const second = await setUp([big], { 'read-01.jsonl': three }).check(COLLECT);

    expect([first.ok && first.value.read, second.ok && second.value.read]).toEqual([0, 1]);
  });

  it('gives the verdicts to the triage, with the items that ask for a full read of an attachment', async () => {
    const { check, files } = setUp([item(1, { attachments: ['offer.pdf (120 KB)'] })], { 'read-01.jsonl': [line(1, { attachments: 'read-needed' })] });
    const summary = await check(COLLECT);

    expect(summary.ok && summary.value.attachmentsToRead).toBe(1);
    expect(files.written[`${READING}/verdicts.md`]).toContain('- mail-1 | mail | action | Subject 1 | asks a review | Mailbox/threads/t1/t.md | attachment: read needed');
  });

  it('stops with no reading, with a collect file that is not there, or with a file that cannot be read or written', async () => {
    const noReading = createReadingCheck({
      files: createFilesFake({ texts: { [COLLECT]: JSON.stringify({ ok: true, startedAt: '2026-12-18T07:00:00.000Z' }) } }),
      logger: createLoggerFake(),
      home: HOME,
    });

    expect(await noReading(COLLECT)).toEqual({ ok: false, error: { step: 'readingCheck', cause: 'no-reading', message: `no reading in ${RUN}: run \`reading\` first` } });
    const results = [
      await setUp([], {}).check('work/none.json'),
      await setUp([], {}, { failReadAt: [`${READING}/items.jsonl`] }).check(COLLECT),
      await setUp([], {}, { failReadAt: [`${READING}/account.json`] }).check(COLLECT),
      await setUp([], { 'read-01.jsonl': [] }, { failReadAt: [`${READING}/read-01.jsonl`] }).check(COLLECT),
      await setUp([], {}, { failWriteAt: [`${READING}/verdicts.md`] }).check(COLLECT),
    ];
    expect(results.map((result) => result.ok)).toEqual([false, false, false, false, false]);
  });

  it('reads a reading folder that cannot be listed as one with no receipt', async () => {
    const { check } = setUp([item(1)], {}, { failListWith: { kind: 'read-failed', path: READING, message: 'no' } });
    const summary = await check(COLLECT);

    expect(summary.ok && [summary.value.notRead, summary.value.retryPacks.length]).toEqual([1, 1]);
  });
});

describe('reading-check, in more cases', () => {
  it('makes no retry pack for an item over the cap, counts only the items to read, and logs the counts', async () => {
    const logger = createLoggerFake();
    const { files } = setUp([item(1), item(2, { state: 'over-cap' }), item(3, { state: 'skipped', rule: 'mail | from | a@example.com' })], {});
    const summary = await createReadingCheck({ files, logger, home: HOME })(COLLECT);

    expect(summary.ok && [summary.value.toRead, summary.value.read, summary.value.notRead, summary.value.retryPacks]).toEqual([1, 0, 2, [`${READING}/pack-r01.md`]]);
    expect([files.written[`${READING}/pack-r01.md`]?.includes('## mail-1 '), files.written[`${READING}/pack-r01.md`]?.includes('## mail-2 ')]).toEqual([true, false]);
    expect(logger.calls).toEqual([{ level: 'info', event: 'reading.checked', meta: { toRead: 1, read: 0, notRead: 2, retryPacks: 1 } }]);
  });

  it('stops with the step and the cause when the items cannot be read or the verdicts cannot be written', async () => {
    const ITEMS = `${READING}/items.jsonl`;

    expect(await setUp([], {}, { failReadAt: [ITEMS] }).check(COLLECT)).toEqual({
      ok: false,
      error: { step: 'readReading', cause: 'read-failed', message: `cannot read ${ITEMS}: cannot read ${ITEMS}` },
    });
    expect(await setUp([], {}, { failWriteAt: [`${READING}/verdicts.md`] }).check(COLLECT)).toEqual({
      ok: false,
      error: { step: 'writeReadingCheck', cause: 'write-failed', message: `cannot write ${READING}/verdicts.md` },
    });
  });
});
