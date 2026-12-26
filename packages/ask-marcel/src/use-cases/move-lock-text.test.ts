import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { DiskFakeSeed } from '../test-helpers/disk-fake.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { LOCK, NOW, OWN, WORK } from '../test-helpers/move-harness.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { lockMove } from './move-lock.ts';

const lockOn = async (seed: DiskFakeSeed): Promise<{ readonly taken: unknown; readonly text: string | undefined }> => {
  const { files, folders, texts } = createDiskFake(seed);
  const taken = await lockMove({ files, folders, processes: createProcessesFake(), clock: createClockFake(NOW, 0), workspace: WORK, pid: OWN });
  return { taken, text: texts.get(LOCK) };
};

describe('the lock of the move of the workspace folder', () => {
  it('names its process and its time, so that another start can tell if it still works', async () => {
    const { taken, text } = await lockOn({});

    expect(JSON.parse(text ?? '')).toEqual({ pid: OWN, at: NOW });
    expect(taken).toEqual({ ok: true, value: text });
  });

  it('gives the error of the disk when it cannot be made: no other start works then', async () => {
    const { taken } = await lockOn({ fail: { claim: LOCK } });

    expect(taken).toEqual({ ok: false, error: { step: 'moveWorkspace', cause: 'failed', message: `failed ${LOCK}` } });
  });
});
