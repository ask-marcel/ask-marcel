import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { DiskFake, DiskFakeSeed } from '../test-helpers/disk-fake.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import type { FileLock } from './file-lock.ts';
import { takeLock } from './file-lock.ts';

const [LOCK, RIGHT, OWN, OTHER] = ['work/.marcel/writes.lock', 'work/.marcel/writes.lock.old', '{"pid":100}', '{"pid":200}'];
const [NOW, TEN_MINUTES_AGO, YOUNGER] = ['2026-12-23T08:00:00.000Z', '2026-12-23T07:50:00.000Z', '2026-12-23T07:50:00.001Z'];

type Took = { readonly taken: unknown; readonly disk: DiskFake; readonly asked: ReadonlyArray<string> };
const take = async (seed: DiskFakeSeed, more: Partial<FileLock> = {}): Promise<Took> => {
  const asked: string[] = [];
  const disk = createDiskFake({
    ...seed,
    texts: { 'work/.marcel/state.json': '{}', ...seed.texts },
    // A start that gets the right to remove a lock makes this file now, so it is young.
    changedAt: { [RIGHT]: NOW, ...seed.changedAt },
    onClaim: (path) => {
      asked.push(path);
    },
  });
  const lock: FileLock = { path: LOCK, text: OWN, tries: 3, isPatient: true, isHeld: async () => true, ...more };
  return { taken: await takeLock({ files: disk.files, folders: disk.folders, clock: createClockFake(NOW, 0) }, lock), disk, asked };
};
const TAKEN = { ok: true, value: true };
const busy = (text: string): object => ({ ok: false, error: { kind: 'busy', text } });

describe('a lock that another start holds', () => {
  it('is asked for as often as the lock says, and not one time more', async () => {
    // The other start ends in the fourth wait, which must never come.
    const waits = { count: 0 };
    const onWait = (texts: Map<string, string>): void => {
      waits.count += 1;
      if (waits.count > 3) texts.delete(LOCK);
    };

    const { taken } = await take({ texts: { [LOCK]: OTHER }, onWait });

    expect([taken, waits.count]).toEqual([busy(OTHER), 3]);
  });

  it('refuses a start that does not wait after one question', async () => {
    const { taken, disk, asked } = await take({ texts: { [LOCK]: OTHER } }, { isPatient: false });

    expect([taken, disk.waits, asked]).toEqual([busy(OTHER), [], [LOCK]]);
  });

  it('gives no text when nobody can read it', async () => {
    const { taken } = await take({ texts: { [LOCK]: OTHER }, fail: { read: LOCK } });

    expect(taken).toEqual(busy(''));
  });
});

describe('a lock that a kill left', () => {
  it('goes, and the right to remove it goes too', async () => {
    const { taken, disk } = await take({ texts: { [LOCK]: OTHER } }, { isHeld: async () => false });

    expect([taken, disk.texts.get(LOCK), disk.texts.has(RIGHT)]).toEqual([TAKEN, OWN, false]);
  });

  it.each<[string, string, object]>([
    ['is old after ten minutes', TEN_MINUTES_AGO, TAKEN],
    ['is not old before that', YOUNGER, busy('')],
  ])('with no text %s', async (_, changedAt, expected) => {
    const { taken } = await take({ texts: { [LOCK]: '' }, changedAt: { [LOCK]: changedAt } });

    expect(taken).toEqual(expected);
  });
});
