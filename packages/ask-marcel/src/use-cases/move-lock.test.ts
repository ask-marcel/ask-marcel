import { describe, expect, it } from 'bun:test';
import { err } from '../domain/result.ts';
import type { DiskFake } from '../test-helpers/disk-fake.ts';
import { BACKUP, LOCK, DONE, NEW, NOW, OLD, OTHER, OWN, PENDING, PLUGIN, WORKSPACE, diskWith, isUnchanged, moveOn } from '../test-helpers/move-harness.ts';

const lockOf = (pid: number, at: string = NOW): string => JSON.stringify({ pid, at });
const TEN_MINUTES_AGO = '2026-12-23T07:50:00.000Z';
const RIGHT = `${LOCK}.old`;

describe('two starts at the same time', () => {
  it('move the folder one time, and both go on', async () => {
    const disk = diskWith();
    const both = { running: [OWN, OTHER] };

    const moved = await Promise.all([moveOn(disk, both)(), moveOn(disk, { ...both, pid: OTHER })()]);

    expect(moved).toEqual([DONE, DONE]);
    expect(disk.texts.has(LOCK)).toBe(false);
    expect(disk.texts.get(`${BACKUP}/plugins/tickets.md`)).toBe(PLUGIN);
  });

  it('the second one waits for the lock of the first, and uses the folder that the first one moved', async () => {
    const onWait = (texts: Map<string, string>): void => {
      for (const path of Object.keys(WORKSPACE)) texts.delete(path);
      texts.set(`${NEW}/memory/profile.md`, 'moved by the first');
      texts.delete(LOCK);
    };
    const disk = diskWith({ onWait, texts: { [LOCK]: lockOf(OTHER) } });

    expect(await moveOn(disk, { running: [OTHER] })()).toEqual(DONE);
    expect(Object.fromEntries(disk.texts)).toEqual({ [`${NEW}/memory/profile.md`]: 'moved by the first' });
  });

  it('the second one stops after ten seconds, names the lock, and leaves it', async () => {
    const disk = diskWith({ texts: { [LOCK]: lockOf(OTHER) } });

    expect(await moveOn(disk, { running: [OTHER] })()).toMatchObject({
      ok: false,
      error: { cause: 'busy', message: expect.stringMatching(/move\.lock\).*again in ten minutes/) as unknown },
    });
    expect(disk.waits).toHaveLength(20);
    expect(disk.texts.get(LOCK)).toBe(lockOf(OTHER));
    expect(isUnchanged(disk)).toBe(true);
  });
});

describe('the lock of a start that is gone', () => {
  it.each([
    ['its process does not run', lockOf(OTHER), []],
    ['it is ten minutes old: its process id names another program now', lockOf(OTHER, TEN_MINUTES_AGO), [OTHER]],
    ['a kill left it with no text, long ago', '', []],
  ])('is removed when %s', async (_, text, running) => {
    const disk = diskWith({ texts: { [LOCK]: text } });

    expect(await moveOn(disk, { running })()).toEqual(DONE);
    expect([disk.texts.has(LOCK), disk.texts.has(RIGHT)]).toEqual([false, false]);
  });

  it('counts while it is young and has no text yet: another start makes it at this moment', async () => {
    const disk = diskWith({ texts: { [LOCK]: '' }, changedAt: { [LOCK]: NOW } });

    expect(await moveOn(disk)()).toMatchObject({ ok: false, error: { cause: 'busy' } });
    expect(disk.texts.get(LOCK)).toBe('');
    expect(isUnchanged(disk)).toBe(true);
  });

  it('is not removed when another start replaced it after this one read it', async () => {
    const onClaim = (path: string, texts: Map<string, string>): void => {
      if (path === RIGHT) texts.set(LOCK, lockOf(OTHER));
    };
    const disk = diskWith({ texts: { [LOCK]: lockOf(300) }, onClaim });

    expect(await moveOn(disk, { running: [OTHER] })()).toMatchObject({ ok: false, error: { cause: 'busy' } });
    expect(disk.texts.get(LOCK)).toBe(lockOf(OTHER));
    expect(isUnchanged(disk)).toBe(true);
  });

  it('is left to the other start that removes it now, and a right to remove it from long ago is removed itself', async () => {
    const young = diskWith({ texts: { [LOCK]: lockOf(300), [RIGHT]: '' }, changedAt: { [RIGHT]: NOW } });
    const old = diskWith({ texts: { [LOCK]: lockOf(300), [RIGHT]: '' } });

    expect(await moveOn(young)()).toMatchObject({ ok: false, error: { cause: 'busy' } });
    expect([young.texts.get(LOCK), young.texts.has(RIGHT), isUnchanged(young)]).toEqual([lockOf(300), true, true]);
    expect(await moveOn(old)()).toEqual(DONE);
    expect(old.texts.has(RIGHT)).toBe(false);
  });
});

// The disk, where another start does something just before this one asks for the first time how old a file is.
const beforeAge = (disk: DiskFake, file: string, act: () => void): DiskFake => {
  let isFirst = true;
  const modifiedAt: DiskFake['folders']['modifiedAt'] = async (path) => {
    if (path === file && isFirst) {
      isFirst = false;
      act();
    }
    return disk.folders.modifiedAt(path);
  };
  return { ...disk, folders: { ...disk.folders, modifiedAt } };
};

describe('a lock and the right to remove it, when other starts work on them at the same moment', () => {
  const RIGHT_AFTER = `${RIGHT}.${Date.parse('2026-01-01T00:00:00.000Z')}`;

  it('an old lock with no text gives no right to remove the new one, which has no text either while another start makes it', async () => {
    const changedAt: Record<string, string> = {};
    const onClaim = (path: string, texts: Map<string, string>): void => {
      if (path !== RIGHT) return;
      texts.set(LOCK, '');
      changedAt[LOCK] = NOW;
    };
    const disk = diskWith({ texts: { [LOCK]: '' }, changedAt, onClaim });

    expect(await moveOn(disk)()).toMatchObject({ ok: false, error: { cause: 'busy' } });
    expect([disk.texts.get(LOCK), disk.texts.has(RIGHT), isUnchanged(disk)]).toEqual(['', false, true]);
  });

  it('a lock that is gone is not an old one: no right is asked for, and the start makes its own lock', async () => {
    const claims: string[] = [];
    const onClaim = (path: string): void => {
      claims.push(path);
    };
    const disk = diskWith({ texts: { [LOCK]: '' }, onClaim });

    expect(await moveOn(beforeAge(disk, LOCK, () => disk.texts.delete(LOCK)))()).toEqual(DONE);
    expect(claims.filter((path) => path.startsWith(LOCK))).toEqual([LOCK, LOCK]);
  });

  it('a right that is gone is not an old one: the one that another start makes next stays', async () => {
    const disk = diskWith({ texts: { [LOCK]: lockOf(300), [RIGHT]: '' }, changedAt: { [RIGHT]: NOW } });
    const modifiedAt: DiskFake['folders']['modifiedAt'] = async (path) => (path === RIGHT ? err({ kind: 'gone', message: 'gone' }) : disk.folders.modifiedAt(path));

    expect(await moveOn({ ...disk, folders: { ...disk.folders, modifiedAt } })()).toMatchObject({ ok: false, error: { cause: 'busy' } });
    expect([disk.texts.get(LOCK), disk.texts.has(RIGHT), isUnchanged(disk)]).toEqual([lockOf(300), true, true]);
  });

  it('of two starts that find the same right from long ago, one goes on, and the other one waits', async () => {
    const disk = diskWith({ texts: { [LOCK]: lockOf(300), [RIGHT]: '', [RIGHT_AFTER]: '' }, changedAt: { [RIGHT_AFTER]: NOW } });

    expect(await moveOn(disk)()).toMatchObject({ ok: false, error: { cause: 'busy' } });
    expect([disk.texts.get(LOCK), disk.texts.has(RIGHT), disk.texts.has(RIGHT_AFTER)]).toEqual([lockOf(300), true, true]);
    expect(disk.waits).toHaveLength(20);
  });

  it('a right from long ago that another start ended and made again in the meantime stays', async () => {
    const changedAt: Record<string, string> = {};
    const onClaim = (path: string): void => {
      if (path === RIGHT_AFTER) changedAt[RIGHT] = NOW;
    };
    const disk = diskWith({ texts: { [LOCK]: lockOf(300), [RIGHT]: '' }, changedAt, onClaim });

    expect(await moveOn(disk)()).toMatchObject({ ok: false, error: { cause: 'busy' } });
    expect([disk.texts.get(LOCK), disk.texts.has(RIGHT), disk.texts.has(RIGHT_AFTER)]).toEqual([lockOf(300), true, false]);
  });

  it('leaves no file when it goes on after a right from long ago', async () => {
    const disk = diskWith({ texts: { [LOCK]: lockOf(300), [RIGHT]: '' } });

    expect(await moveOn(disk)()).toEqual(DONE);
    expect(
      disk.texts
        .keys()
        .filter((path) => path.startsWith(LOCK))
        .toArray()
    ).toEqual([]);
  });

  it('removes its own right last, so that no other start gets the right to the old one before that one is gone', async () => {
    const removed: string[] = [];
    const disk = diskWith({ texts: { [LOCK]: lockOf(300), [RIGHT]: '' } });
    const remove: DiskFake['files']['remove'] = async (path) => {
      if (path.startsWith(LOCK)) removed.push(path);
      return disk.files.remove(path);
    };

    await moveOn({ ...disk, files: { ...disk.files, remove } })();

    expect(removed).toEqual([LOCK, RIGHT, RIGHT_AFTER, LOCK]);
  });
});

const takeOver = (path: string, texts: Map<string, string>): void => {
  if (path === `${OLD}/${PENDING}`) texts.set(LOCK, lockOf(OTHER));
};
const takeAway = (path: string, texts: Map<string, string>): void => {
  if (path === `${OLD}/${PENDING}`) for (const one of Object.keys(WORKSPACE)) texts.delete(one);
};

describe('the end of a move', () => {
  it('leaves the lock of another start that took it over', async () => {
    const disk = diskWith({ onClaim: takeOver });

    expect(await moveOn(disk)()).toEqual(DONE);
    expect(disk.texts.get(LOCK)).toBe(lockOf(OTHER));
  });

  it('makes no old folder when it is gone at the moment of the mark', async () => {
    const disk = diskWith({ onClaim: takeAway });

    expect(await moveOn(disk)()).toMatchObject({ ok: false, error: { cause: 'gone' } });
    expect(disk.texts.size).toBe(0);
  });
});
