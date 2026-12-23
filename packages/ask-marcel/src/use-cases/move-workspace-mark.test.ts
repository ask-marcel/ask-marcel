import { describe, expect, it } from 'bun:test';
import type { DiskFake } from '../test-helpers/disk-fake.ts';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { DONE, LOCK, NEW, OLD, PAGE, PENDING, diskWith, isUnchanged, moveOn } from '../test-helpers/move-harness.ts';
import type { MoveWorkspace } from './move-workspace.ts';

// Two days after the first start.
const LATER = '2026-12-25T10:00:00.000Z';
const ARCHIVE = `${NEW}/archive/`;

// The folders with the texts of before: one for each move.
const backupsOf = (disk: DiskFake): ReadonlyArray<string> => [
  ...new Set(
    disk.texts
      .keys()
      .filter((path) => path.startsWith(ARCHIVE))
      .map((path) => path.slice(ARCHIVE.length).split('/', 1)[0] ?? '')
  ),
];

const reasonOf = async (move: MoveWorkspace): Promise<string> => {
  const moved = await move();
  return moved.ok ? 'it moved' : moved.error.message;
};

describe('the time of a move', () => {
  it('is the one of its first start: a later start puts the texts of before into the same folder', async () => {
    const stopped = diskWith({ fail: { write: PAGE } });
    await moveOn(stopped)();
    const disk = createDiskFake({ texts: Object.fromEntries(stopped.texts) });

    expect(await moveOn(disk, { now: LATER })()).toEqual(DONE);

    expect(backupsOf(disk)).toEqual(['rename-2026-12-23T08-00-00']);
    expect(disk.texts.has(PAGE)).toBe(true);
  });

  it.each(['{}', '{ "at": 5 }', '{ "at": "yesterday" }'])('is the one of the later start when the mark has none: %s', async (mark) => {
    const disk = createDiskFake({ texts: { [`${NEW}/${PENDING}`]: mark } });

    expect(await moveOn(disk, { now: LATER })()).toEqual(DONE);

    expect(backupsOf(disk)).toEqual(['rename-2026-12-25T10-00-00']);
  });
});

describe('what a stopped move says', () => {
  it('names the mark that it could not write, and says that nothing moved', async () => {
    const disk = diskWith({ fail: { claim: `${OLD}/${PENDING}` } });

    expect(await reasonOf(moveOn(disk))).toBe(`failed ${OLD}/${PENDING}. Nothing moved.`);
  });

  it('names both folders of a rename that failed, with no advice on open files', async () => {
    const disk = diskWith({ renameErrors: ['failed'] });

    expect(await reasonOf(moveOn(disk))).toBe(`cannot rename ${OLD} to ${NEW}: failed ${OLD}. Nothing moved.`);
  });
});

// The program looks at the old folder three times: before the lock, with the lock, and at the end.
const failingAt = (disk: DiskFake, look: number): DiskFake => {
  const looks: string[] = [];
  const kindOf: DiskFake['folders']['kindOf'] = async (path) => {
    if (path === OLD) looks.push(path);
    return path === OLD && looks.length === look ? { ok: false, error: { kind: 'failed', message: `failed ${path}` } } : disk.folders.kindOf(path);
  };
  return { ...disk, folders: { ...disk.folders, kindOf } };
};

describe('a folder that cannot be read any more while the move runs', () => {
  it('stops the move before the rename, and gives the lock back', async () => {
    const disk = diskWith();
    const move = moveOn(failingAt(disk, 2));

    expect(await reasonOf(move)).toContain(`failed ${OLD}`);

    expect(isUnchanged(disk)).toBe(true);
    expect(disk.texts.has(LOCK)).toBe(false);
  });

  it('stops the command after the move, and the next start finds the move done', async () => {
    const disk = diskWith();
    const move = moveOn(failingAt(disk, 3));

    expect(await reasonOf(move)).toContain(`failed ${OLD}`);

    expect(await moveOn(disk)()).toEqual(DONE);
  });
});
