import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { LoggerFake } from '../test-helpers/logger-fake.ts';
import type { Snapshot } from './snapshot.ts';
import { createSnapshot } from './snapshot.ts';

const NOW = '2026-11-30T09:00:00.000Z';
const HOME = 'work/.auto-chef';
const COLLECT = 'work/collect-output.json';
const INPUT = 'work/snapshot-input.json';
const FOLDER = `${HOME}/learn/snapshots/2026-11-30T07-55-00Z`;
const COLLECT_TEXT = JSON.stringify({ ok: true, startedAt: '2026-11-30T07:55:00.000Z', sources: [], agentPlugins: [] });

const draft = (id: string, fields: Record<string, unknown> = {}): Record<string, unknown> => ({
  id,
  internetMessageId: `<${id}@mail>`,
  subject: 'Re: Booking of order 4711 failed',
  to: ['s.lee@example.com'],
  cc: [],
  text: 'Hello Sam,\nThe booking works again since 10:00.\nThanks',
  ...fields,
});
const inputOf = (drafts: ReadonlyArray<Record<string, unknown>>, moves: ReadonlyArray<Record<string, unknown>> = []): string =>
  JSON.stringify({ signature: 'Owner Name', drafts, moves });

const run = async (files: FilesFake, input: string = INPUT, logger: LoggerFake = createLoggerFake()): Promise<Awaited<ReturnType<Snapshot>>> => {
  const snapshot = createSnapshot({ files, clock: createClockFake(NOW, 0), logger, home: HOME });
  return snapshot(COLLECT, input);
};
const invalid = (reason: string): Awaited<ReturnType<Snapshot>> => ({ ok: false, error: { step: 'snapshot', cause: 'invalid-input', message: `${INPUT}: ${reason}` } });
const seeded = (input: string): FilesFake => createFilesFake({ texts: { [COLLECT]: COLLECT_TEXT, [INPUT]: input } });

describe('keeping what the run proposed for the learn loop', () => {
  it('snapshot keeps each proposed draft in one file named by the hex of the last 12 characters of its id, with the moves and the signature, and refuses two drafts that give one file name', async () => {
    const moves = [{ key: '<m1@mail>', subject: 'Invoice 88', folder: 'Finance' }];
    const files = seeded(inputOf([draft('AAMkAGI2-draft-0001'), draft('AAMkAGI2-DRAFT-0002', { to: ['r.moss@example.com'], cc: ['p.green@example.com'] })], moves));

    const logger = createLoggerFake();
    const result = await run(files, INPUT, logger);

    expect(result).toEqual({ ok: true, value: { stamp: '2026-11-30T07-55-00Z', drafts: 2, moves: 1, folder: FOLDER } });
    expect(files.written).toEqual({
      [`${FOLDER}/322d64726166742d30303031.json`]: `${JSON.stringify(draft('AAMkAGI2-draft-0001'), undefined, 2)}\n`,
      [`${FOLDER}/322d44524146542d30303032.json`]: `${JSON.stringify(draft('AAMkAGI2-DRAFT-0002', { to: ['r.moss@example.com'], cc: ['p.green@example.com'] }), undefined, 2)}\n`,
      [`${FOLDER}/moves.json`]: `${JSON.stringify(moves, undefined, 2)}\n`,
      [`${FOLDER}/meta.json`]: `${JSON.stringify({ signature: 'Owner Name', takenAt: NOW }, undefined, 2)}\n`,
    });

    expect(logger.calls).toEqual([{ level: 'info', event: 'learn.snapshot', meta: { drafts: 2, moves: 1 } }]);

    const clash = seeded(inputOf([draft('AAMkAGI2-draft-0001'), draft('AAMkAGI2-draft-0003'), draft('BBMkZZZ2-draft-0001')]));

    expect(await run(clash)).toEqual({
      ok: false,
      error: { step: 'snapshot', cause: 'name-clash', message: 'two drafts give the file name 322d64726166742d30303031.json: AAMkAGI2-draft-0001, BBMkZZZ2-draft-0001' },
    });
    expect(clash.written).toEqual({});

    const badInputs = [
      ['not json', 'no drafts list'],
      [inputOf([draft('a', { to: 's.lee@example.com' })]), 'a draft needs id, internetMessageId, subject, to, cc and text'],
      [inputOf([draft('a', { cc: [1] })]), 'a draft needs id, internetMessageId, subject, to, cc and text'],
      [inputOf([draft('a', { cc: undefined })]), 'a draft needs id, internetMessageId, subject, to, cc and text'],
      [inputOf([draft('a', { to: undefined })]), 'a draft needs id, internetMessageId, subject, to, cc and text'],
      [inputOf([draft('a', { text: 5 })]), 'a draft needs id, internetMessageId, subject, to, cc and text'],
      [JSON.stringify({ signature: 'Owner Name', drafts: [{ id: 'x' }], moves: [] }), 'a draft needs id, internetMessageId, subject, to, cc and text'],
      [JSON.stringify({ signature: 'Owner Name', drafts: [draft('a')], moves: [{ key: 'k' }] }), 'a move needs key, subject and folder'],
      [JSON.stringify({ drafts: [], moves: [] }), 'no signature'],
      [JSON.stringify({ signature: 'Owner Name', drafts: [] }), 'no moves list'],
    ] as const;
    for (const [text, reason] of badInputs) expect(await run(seeded(text))).toEqual(invalid(reason));
  });

  it('a second snapshot of the same draft in the same run replaces the first, so that diff does not see the run update as an edit of the owner', async () => {
    const updated = draft('AAMkAGI2-draft-0001', { text: 'Hello Sam,\nThe booking works again since 09:40.\nThanks' });
    const files = createFilesFake({ texts: { [COLLECT]: COLLECT_TEXT, [INPUT]: inputOf([draft('AAMkAGI2-draft-0001')]), 'work/second-input.json': inputOf([updated]) } });

    await run(files);
    const result = await run(files, 'work/second-input.json');

    expect(result.ok).toBe(true);
    expect(Object.keys(files.written)).toHaveLength(3);
    expect(files.written[`${FOLDER}/322d64726166742d30303031.json`]).toBe(`${JSON.stringify(updated, undefined, 2)}\n`);
  });

  it('when the input file cannot be read or a snapshot file cannot be written, snapshot stops with the file error', async () => {
    const noInput = await run(seeded(inputOf([])), 'work/absent.json');

    expect(noInput).toEqual({ ok: false, error: { step: 'readInput', cause: 'not-found', message: 'no such path: work/absent.json' } });

    const logger = createLoggerFake();
    const blocked = createFilesFake({ texts: { [COLLECT]: COLLECT_TEXT, [INPUT]: inputOf([draft('AAMkAGI2-draft-0001')]) }, failWriteAt: [`${FOLDER}/moves.json`] });

    expect(await run(blocked, INPUT, logger)).toEqual({ ok: false, error: { step: 'snapshot', cause: 'write-failed', message: `cannot write ${FOLDER}/moves.json` } });
    expect(Object.keys(blocked.written)).toEqual([`${FOLDER}/322d64726166742d30303031.json`]);
    expect(logger.calls).toEqual([]);
  });
});
