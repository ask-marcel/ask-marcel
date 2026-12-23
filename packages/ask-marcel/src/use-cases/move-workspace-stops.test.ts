import { describe, expect, it } from 'bun:test';
import { createDiskFake } from '../test-helpers/disk-fake.ts';
import { BACKUP, LOCK, DONE, NEW, NEWS, NOW, OLD, OTHER, PAGE, PENDING, PLUGIN, WORKSPACE, diskWith, isUnchanged, moveOn } from '../test-helpers/move-harness.ts';

const at = (minutesAgo: number): string => new Date(Date.parse(NOW) - minutesAgo * 60_000).toISOString();

describe('a move while other work writes in the old folder', () => {
  const sync = { [`${OLD}/store-sync.json`]: JSON.stringify({ pid: OTHER, startedAt: at(5), window: { since: 'all' }, sources: [], background: true, earlier: null, end: null }) };
  const update = { [`${OLD}/store/.sync.lock`]: JSON.stringify({ pid: OTHER, started: at(5), command: 'update' }) };
  const updateOfOldTool = { [`${OLD}/store/.decant.lock`]: JSON.stringify({ pid: OTHER, started: at(5), command: 'update' }) };
  const apply = (minutesAgo: number): Readonly<Record<string, string>> => ({ [`${OLD}/writes/a.json`]: JSON.stringify({ apply: { pid: OTHER, at: at(minutesAgo) } }) });

  it.each([
    ['a store sync', sync, 'a store sync since'],
    ['a collect that updates the store', update, 'an update of the store'],
    ['a collect of the version before', updateOfOldTool, 'an update of the store'],
    ['a write batch', apply(5), 'a write batch'],
  ])('waits for the end of %s: it stops, says so, and nothing moves', async (_, texts, reason) => {
    const disk = diskWith({ texts });

    const moved = await moveOn(disk, { running: [OTHER] })();

    expect(moved).toMatchObject({ ok: false, error: { step: 'moveWorkspace', cause: 'busy' } });
    expect(moved.ok ? '' : moved.error.message).toContain(reason);
    expect(moved.ok ? '' : moved.error.message).toContain(`process ${OTHER}`);
    expect(isUnchanged(disk)).toBe(true);
    expect(disk.texts.has(LOCK)).toBe(false);
  });

  it.each([
    ['a store sync', sync],
    ['an update of the store', update],
    ['a write batch', apply(5)],
  ])('moves when the process of %s is gone', async (_, texts) => {
    const disk = diskWith({ texts });

    expect(await moveOn(disk)()).toEqual(DONE);
  });

  it('moves when the lock of a write batch is old: its process id names another program now', async () => {
    const disk = diskWith({ texts: apply(15) });

    expect(await moveOn(disk, { running: [OTHER] })()).toEqual(DONE);
  });
});

describe('a rename that Windows refuses', () => {
  it('is tried again, for a program that lets go of the file after a moment', async () => {
    const disk = diskWith({ renameErrors: ['in-use', 'in-use', 'in-use', 'in-use'] });

    expect(await moveOn(disk)()).toEqual(DONE);
    expect(disk.waits).toEqual([500, 500, 500, 500]);
  });

  it('stops after five tries, says what to close, and nothing moved', async () => {
    const disk = diskWith({ renameErrors: ['in-use', 'in-use', 'in-use', 'in-use', 'in-use'] });

    const moved = await moveOn(disk)();

    expect(moved).toMatchObject({ ok: false, error: { cause: 'in-use' } });
    expect(moved.ok ? '' : moved.error.message).toContain('close editors, terminals and file windows');
    expect(moved.ok ? '' : moved.error.message).toEndWith('Nothing moved.');
    expect(isUnchanged(disk)).toBe(true);
    expect(disk.texts.has(LOCK)).toBe(false);
    expect(await moveOn(disk)()).toEqual(DONE);
  });

  it('is not tried again for another reason', async () => {
    const disk = diskWith({ renameErrors: ['failed'] });

    const moved = await moveOn(disk)();

    expect(moved).toMatchObject({ ok: false, error: { cause: 'failed' } });
    expect(moved.ok ? '' : moved.error.message).not.toContain('close editors');
    expect(disk.waits).toEqual([]);
  });
});

describe('a move that was cut off', () => {
  const mark = JSON.stringify({ from: '.auto-chef', at: NOW });

  it('before the rename: the next start does all of it', async () => {
    const disk = diskWith({ texts: { [`${OLD}/${PENDING}`]: mark, [LOCK]: JSON.stringify({ pid: OTHER, at: NOW }) } });

    expect(await moveOn(disk, { now: '2026-12-25T10:00:00.000Z' })()).toEqual(DONE);
    expect(disk.texts.get(`${NEW}/plugins/tickets.md`)).toContain('.marcel/data');
    expect(disk.texts.has(`${NEW}/${PENDING}`)).toBe(false);
  });

  it('after the rename: the next start does the texts that are left, in the folder of the same move, and the first text of before stays', async () => {
    const texts = Object.fromEntries(Object.entries(WORKSPACE).map(([path, text]) => [path.replace(`${OLD}/`, () => `${NEW}/`), text]));
    const disk = createDiskFake({ texts: { ...texts, [`${NEW}/${PENDING}`]: mark, [`${BACKUP}/plugins/tickets.md`]: 'the first text' } });

    expect(await moveOn(disk, { now: '2026-12-25T10:00:00.000Z' })()).toEqual(DONE);

    expect(disk.texts.get(`${NEW}/plugins/tickets.md`)).toContain('.marcel/data');
    expect(disk.texts.get(`${BACKUP}/plugins/tickets.md`)).toBe('the first text');
    expect(disk.texts.has(OLD)).toBe(true);
    expect(disk.texts.has(`${NEW}/${PENDING}`)).toBe(false);
  });

  it('between two texts: the page lists the text that the first start changed too', async () => {
    const disk = createDiskFake({ texts: { [`${NEW}/${PENDING}`]: mark, [`${NEW}/memory/a.md`]: '.marcel/x', [`${BACKUP}/memory/a.md`]: '.auto-chef/x' } });

    await moveOn(disk)();

    expect(disk.texts.get(PAGE)).toContain('- memory/a.md\n');
  });

  it.each(['{}', 'not JSON', '{ "at": "yesterday" }'])('with a mark that has no time, the time of the next start is the one of the move: %s', async (broken) => {
    const disk = createDiskFake({ texts: { [`${NEW}/${PENDING}`]: broken } });

    expect(await moveOn(disk)()).toEqual(DONE);
  });

  it.each([
    ['a text that cannot be read', { read: `${NEW}/plugins/tickets.md` }],
    ['a copy of before that cannot be written', { copy: `${BACKUP}/plugins/tickets.md` }],
    ['a text that cannot be written', { write: `${NEW}/plugins/tickets.md` }],
    ['a state file that cannot be written', { write: `${NEW}/plugins-approved.json` }],
    ['a folder of texts that cannot be listed', { list: `${NEW}/memory` }],
    ['a folder of the state that cannot be listed', { list: `${NEW}/writes` }],
    ['the page that cannot be written', { write: PAGE }],
    ['the news that cannot be written', { write: NEWS }],
    ['the mark of the move that cannot be removed', { remove: `${NEW}/${PENDING}` }],
  ])('by %s: it stops with the reason, and the next start does the rest', async (_, fail) => {
    const disk = diskWith({ fail });

    const moved = await moveOn(disk)();

    expect(moved).toMatchObject({ ok: false, error: { step: 'moveWorkspace', message: expect.stringContaining(NEW) } });
    expect(disk.texts.has(LOCK)).toBe(false);
    const next = createDiskFake({ texts: Object.fromEntries(disk.texts) });
    expect(await moveOn(next)()).toEqual(DONE);
    expect(next.texts.get(`${NEW}/plugins/tickets.md`)).toBe(PLUGIN.replace('.auto-chef', '.marcel'));
    expect(next.texts.get(`${BACKUP}/plugins/tickets.md`)).toBe(PLUGIN);
  });

  it('is finished also when an old version made the old folder again beside the new one: it stays, and the answer names it', async () => {
    const disk = createDiskFake({ texts: { [`${OLD}/data/a.md`]: 'back', [`${NEW}/${PENDING}`]: mark, [`${NEW}/plugins/tickets.md`]: PLUGIN } });

    expect(await moveOn(disk)()).toMatchObject({ ok: true, value: { leftBehind: OLD } });
    expect(disk.texts.get(`${NEW}/plugins/tickets.md`)).toContain('.marcel/data');
    expect(disk.texts.get(`${OLD}/data/a.md`)).toBe('back');
  });
});

describe('a workspace that cannot be read or written', () => {
  it.each([
    ['the old folder', { exists: OLD }],
    ['the new folder', { exists: NEW }],
    ['the mark of a move', { exists: `${NEW}/${PENDING}` }],
    ['the lock', { claim: LOCK }],
    ['the old folder for its mark', { claim: `${OLD}/${PENDING}` }],
  ])('stops the command with the reason, and nothing moves: %s', async (_, fail) => {
    const disk = diskWith({ fail });

    expect(await moveOn(disk)()).toMatchObject({ ok: false, error: { step: 'moveWorkspace' } });
    expect(isUnchanged(disk)).toBe(true);
    expect(disk.texts.has(LOCK)).toBe(false);
  });
});
