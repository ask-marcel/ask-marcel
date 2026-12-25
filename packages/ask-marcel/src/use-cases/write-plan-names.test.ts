import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { DiskFake } from '../test-helpers/disk-fake.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createAlone } from './alone.ts';
import type { WritePlan } from './write-plan.ts';
import { createWritePlan } from './write-plan.ts';

const WORK = 'C:/work';
const HOME = `${WORK}/.marcel`;
const NOW = '2026-12-17T09:15:59.000Z';
const [ONE, TWO] = [100, 200];
const [FIRST, SECOND, THIRD] = ['2026-12-17T09-15-59Z', '2026-12-17T09-16-00Z', '2026-12-17T09-16-01Z'];
const batchAt = (id: string): string => `${HOME}/writes/${id}.json`;
const [RUN_A, RUN_B] = [`${HOME}/runs/2026-12-17T08-00-00Z`, `${HOME}/runs/2026-12-17T08-30-00Z`];

const runTexts = (run: string, startedAt: string): Readonly<Record<string, string>> => {
  const messages = [{ id: 'AAMk-a', key: '<a@mail>' }];
  const move = { thread: 'Mailbox/a.md', subject: 'Subject', from: 'Inbox', to: 'Waiting', rule: null, summary: 'They must answer.', last: startedAt, messages };
  return {
    [`${run}/collect.json`]: JSON.stringify({ ok: true, startedAt, endedAt: startedAt, storeBusy: false }),
    [`${run}/moves.json`]: JSON.stringify({ version: 1, at: startedAt, moves: [move] }),
  };
};
const TEXTS = { ...runTexts(RUN_A, '2026-12-17T08:00:00.000Z'), ...runTexts(RUN_B, '2026-12-17T08:30:00.000Z') };

const planOn = (disk: DiskFake, pid: number): WritePlan => {
  const answer = { exitCode: 0, output: JSON.stringify({ ok: true, data: { dryRun: true, command: 'x', changes: [{ action: 'x', target: '/x' }] } }) };
  const processes = { ...createProcessesFake({}, { running: [ONE, TWO] }), run: async () => ok(answer) };
  // Each read gives the other start its turn, as on a real disk.
  const readText: DiskFake['files']['readText'] = async (path) => {
    const text = await disk.files.readText(path);
    await Bun.sleep(0);
    return text;
  };
  const deps = { files: { ...disk.files, readText }, processes, clock: createClockFake(NOW, 0), home: HOME };
  const alone = createAlone({ ...deps, folders: disk.folders, pid, name: 'write-plan', step: 'writePlan' });
  return createWritePlan({ ...deps, logger: createLoggerFake(), workspace: WORK, alone });
};
const batchIn = (disk: DiskFake, id: string): unknown => JSON.parse(disk.texts.get(batchAt(id)) ?? '{}');

describe('the name of a batch', () => {
  it('two plans at the same moment give two batches, each in a file of its own', async () => {
    const disk = createDiskFake({ texts: TEXTS });
    const [one, two] = [planOn(disk, ONE), planOn(disk, TWO)];
    const both = [one(`${RUN_A}/collect.json`), two(`${RUN_B}/collect.json`)];

    const results = await Promise.all(both);

    expect(results).toMatchObject([{ value: { batch: FIRST } }, { value: { batch: SECOND } }]);
    expect([batchIn(disk, FIRST), batchIn(disk, SECOND)]).toMatchObject([
      { id: FIRST, run: RUN_A },
      { id: SECOND, run: RUN_B },
    ]);
    expect(disk.texts.get(`${RUN_B}/write-batch.md`)).toContain(SECOND);
    expect(disk.texts.has(`${HOME}/write-plan.lock`)).toBe(false);
  });

  it('a batch of the same second stays as it is, and the next free second is the name', async () => {
    const disk = createDiskFake({ texts: { ...TEXTS, [batchAt(FIRST)]: 'one', [batchAt(SECOND)]: 'two' } });

    const result = await planOn(disk, ONE)(`${RUN_A}/collect.json`);

    expect(result).toMatchObject({ ok: true, value: { batch: THIRD, file: batchAt(THIRD) } });
    expect(batchIn(disk, THIRD)).toMatchObject({ id: THIRD });
    expect([disk.texts.get(batchAt(FIRST)), disk.texts.get(batchAt(SECOND))]).toEqual(['one', 'two']);
  });

  it('a batch file that cannot be read is not written over: the plan stops', async () => {
    const disk = createDiskFake({ texts: { ...TEXTS, [batchAt(FIRST)]: 'one' }, fail: { read: batchAt(FIRST) } });

    const result = await planOn(disk, ONE)(`${RUN_A}/collect.json`);

    expect(result).toEqual({ ok: false, error: { step: 'writePlan', cause: 'read-failed', message: `read-failed ${batchAt(FIRST)}` } });
    expect(disk.texts.get(batchAt(FIRST))).toBe('one');
  });
});
