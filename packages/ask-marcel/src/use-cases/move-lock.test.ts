import { describe, expect, it } from 'bun:test';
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
