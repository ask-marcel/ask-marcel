import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { isRetryPack, readReadingRun } from './reading-run.ts';

const RUN = 'work/.auto-chef/runs/2026-12-18T07-00-00Z';
const FOLDER = `${RUN}/reading`;
const TEXT = 'The price of the offer is twelve euros for each unit';

const itemLine = (id: string, state: string): string =>
  JSON.stringify({
    id,
    kind: 'mail',
    source: 'Mailbox/threads/a/a.md',
    title: 'Offer',
    at: '2026-12-18T06:00:00Z',
    text: TEXT,
    attachments: [],
    marks: [],
    carried: null,
    runs: 0,
    state,
    rule: null,
  });

const line = (verdict: string, read = true): string => JSON.stringify({ id: 'i1', part: 1, read, verdict, reason: verdict, quote: 'price of the offer' });

const HEAD = JSON.stringify({ run: '2026-12-18T07-00-00Z', baseline: true, packs: 3, rules: [{ rule: 'mail | from | a@example.com', count: 2 }], until: '2026-12-18T07:00:00Z' });

const runOf = async (seed: FilesFakeSeed): ReturnType<typeof readReadingRun> =>
  readReadingRun(
    createFilesFake({ folders: { [FOLDER]: [] }, ...seed, texts: { [`${FOLDER}/items.jsonl`]: itemLine('i1', 'to-read'), [`${FOLDER}/account.json`]: HEAD, ...seed.texts } }),
    RUN
  );

describe('reading the reading folder of a run', () => {
  it('reads the head of the account', async () => {
    const run = await runOf({});

    expect(run.ok && run.value?.head).toEqual({ run: '2026-12-18T07-00-00Z', baseline: true, packs: 3, rules: ['mail | from | a@example.com'], until: '2026-12-18T07:00:00Z' });
  });

  it('gives a default to each field of the head that is missing or of the wrong type, and the name of a rule in each form', async () => {
    const head = JSON.stringify({ run: 5, baseline: 'true', packs: '3', until: 7, rules: [{ rule: 'a' }, 'b', null, { count: 2 }] });
    const run = await runOf({ texts: { [`${FOLDER}/account.json`]: head } });
    const empty = await runOf({ texts: { [`${FOLDER}/account.json`]: JSON.stringify({ rules: 'none' }) } });

    expect(run.ok && run.value?.head).toEqual({ run: '', baseline: false, packs: 0, rules: ['a', 'b', 'null', '[object Object]'], until: '' });
    expect(empty.ok && empty.value?.head).toEqual({ run: '', baseline: false, packs: 0, rules: [], until: '' });
  });

  it('reads the receipts of the packs in their number order, then the retry packs, so that the last reader wins', async () => {
    const run = await runOf({
      folders: { [FOLDER]: ['read-r01.jsonl', 'read-10.jsonl', 'read-02.jsonl', 'pack-01.md'] },
      texts: {
        [`${FOLDER}/read-02.jsonl`]: `${line('fyi')}\n`,
        [`${FOLDER}/read-10.jsonl`]: `${line('done', false)}\n`,
        [`${FOLDER}/read-r01.jsonl`]: `${line('action')}\n`,
      },
    });
    const packsOnly = await runOf({
      folders: { [FOLDER]: ['read-10.jsonl', 'read-02.jsonl'] },
      texts: { [`${FOLDER}/read-02.jsonl`]: `${line('fyi')}\n`, [`${FOLDER}/read-10.jsonl`]: `${line('done')}\n` },
    });

    expect(run.ok && run.value?.outcomes.get('i1')).toEqual({ read: true, verdict: 'action', reason: 'action', attachmentsNeeded: false });
    expect(packsOnly.ok && run.ok && [packsOnly.value?.outcomes.get('i1'), run.value?.names]).toEqual([
      { read: true, verdict: 'done', reason: 'done', attachmentsNeeded: false },
      ['read-r01.jsonl', 'read-10.jsonl', 'read-02.jsonl', 'pack-01.md'],
    ]);
  });

  it('reads no file whose name is not exactly a receipt name', async () => {
    const run = await runOf({ folders: { [FOLDER]: ['xread-01.jsonl', 'read-01.jsonl.bak'] }, failReadAt: [`${FOLDER}/xread-01.jsonl`, `${FOLDER}/read-01.jsonl.bak`] });

    expect(run.ok && run.value?.outcomes.get('i1')?.read).toBe(false);
  });

  it('gives an outcome only to the items to read, and no file name when the folder cannot be listed', async () => {
    const items = `${itemLine('i1', 'to-read')}\n${itemLine('i2', 'skipped')}\n`;
    const run = await runOf({ texts: { [`${FOLDER}/items.jsonl`]: items }, failListWith: { kind: 'read-failed', path: FOLDER, message: 'no' } });

    expect(run.ok && [[...(run.value?.outcomes.keys() ?? [])], run.value?.names]).toEqual([['i1'], []]);
  });

  it('is no run when the items file is not there, and a failure with the path when a file cannot be read', async () => {
    const files = (failReadAt: ReadonlyArray<string>): FilesFakeSeed => ({ folders: { [FOLDER]: ['read-01.jsonl'] }, texts: { [`${FOLDER}/read-01.jsonl`]: '' }, failReadAt });
    const failure = (path: string): Awaited<ReturnType<typeof readReadingRun>> => ({
      ok: false,
      error: { step: 'readReading', cause: 'read-failed', message: `cannot read ${path}: cannot read ${path}` },
    });

    expect(await readReadingRun(createFilesFake({}), RUN)).toEqual({ ok: true, value: undefined });
    expect(await runOf(files([`${FOLDER}/items.jsonl`]))).toEqual(failure(`${FOLDER}/items.jsonl`));
    expect(await runOf(files([`${FOLDER}/account.json`]))).toEqual(failure(`${FOLDER}/account.json`));
    expect(await runOf(files([`${FOLDER}/read-01.jsonl`]))).toEqual(failure(`${FOLDER}/read-01.jsonl`));
  });
});

describe('the name of a retry pack', () => {
  it('is pack-r and a number, and nothing before or after', () => {
    expect(['pack-r01.md', 'pack-01.md', 'xpack-r01.md', 'pack-r01.md.bak'].map((name) => isRetryPack(name))).toEqual([true, false, false, false]);
  });
});
