import { describe, expect, it } from 'bun:test';
import type { BackupDeps } from './backup.ts';
import { createBackup } from './backup.ts';
import { readBackup } from '../domain/backup-file.ts';
import { backupWorld, HOME, PLAN, WORK } from '../test-helpers/backup-world.ts';

// While a file is saved, a real folder can give neither its old nor its new entry in one list.
const PROFILE = 'memory/profile.md';
const HOLE = 'files of the work folder are being saved right now. Wait a minute, then try again. No backup was made';

type Made = { readonly error?: unknown; readonly paths?: ReadonlyArray<string>; readonly leftOut?: unknown; readonly zips: number };
// `isHidden`: is this file missing in the list number `list` of its folder?
const makeWith = async (isHidden: (path: string, list: number) => boolean, texts: Readonly<Record<string, string>> = {}): Promise<Made> => {
  const { disk, deps } = backupWorld({ texts });
  const lists = new Map<string, number>();
  const list: BackupDeps['plain']['list'] = async (folder) => {
    const listed = await disk.plain.list(folder);
    const count = (lists.get(folder) ?? 0) + 1;
    lists.set(folder, count);
    return listed.ok ? { ok: true, value: listed.value.filter(({ name }) => !isHidden(`${folder}/${name}`, count)) } : listed;
  };
  const made = await createBackup({ ...deps, plain: { ...disk.plain, list } })({ cloudOk: false });
  const zips = disk.bytes
    .keys()
    .filter((path) => path.includes('/backups/'))
    .toArray().length;
  if (!made.ok) return { error: made.error, zips };
  if (!made.value.made) throw new Error('it asked');
  const zip = readBackup(disk.bytes.get(made.value.file) ?? new Uint8Array());
  return { paths: zip.ok ? zip.value.files.map(({ path }) => path) : [], leftOut: made.value.leftOut, zips };
};
const NOTHING_HIDDEN = (): boolean => false;
const whole = await makeWith(NOTHING_HIDDEN);

describe('a backup while files are saved', () => {
  it.each([
    [PROFILE, 1],
    [PROFILE, 2],
    ['memory/archive/2026-11/decisions.md', 1],
    ['items.json', 1],
    ['plugins/orders.md', 2],
  ])('has %s also when list number %d does not show it', async (path, at) => {
    expect(await makeWith((one, list) => one === `${HOME}/${path}` && list === at)).toEqual(whole);
  });

  it('takes the newest plan, not the one before, and an older plan is no gap', async () => {
    expect(await makeWith((path, list) => path === `${WORK}/${PLAN}` && list === 1)).toEqual(whole);
    const newest = await makeWith((path, list) => path === `${WORK}/${PLAN}` && list > 1);
    expect(newest).toEqual({ error: { step: 'backup', cause: 'busy', message: HOLE }, zips: 0 });
  });

  it('stops when a file was seen one time, is there, and stays out of each later list', async () => {
    expect(await makeWith((path, list) => path === `${HOME}/${PROFILE}` && list > 1)).toEqual({ error: { step: 'backup', cause: 'busy', message: HOLE }, zips: 0 });
  });

  it('takes one look when nobody saves anything: it does not read the files again', async () => {
    const reads: string[] = [];
    const { deps } = backupWorld({
      fault: ({ act, path }) => {
        if (act === 'read') reads.push(path);
      },
    });

    expect(await createBackup(deps)({ cloudOk: false })).toMatchObject({ ok: true, value: { made: true } });
    expect(reads.filter((path) => path === `${HOME}/plugins/orders.md`)).toHaveLength(1);
  });

  it('stops when no list shows the items, which have a fixed name', async () => {
    expect(await makeWith((path) => path === `${HOME}/items.json`)).toMatchObject({ error: { cause: 'busy' }, zips: 0 });
  });

  it('goes on without a file that the owner deleted in between', async () => {
    const world = backupWorld();
    let lists = 0;
    const list: BackupDeps['plain']['list'] = async (folder) => {
      if (folder === `${HOME}/memory`) lists += 1;
      if (lists === 2) world.disk.bytes.delete(`${HOME}/${PROFILE}`);
      return world.disk.plain.list(folder);
    };

    expect(await createBackup({ ...world.deps, plain: { ...world.disk.plain, list } })({ cloudOk: false })).toMatchObject({
      ok: true,
      value: { made: true, memoryFiles: 1, leftOut: [] },
    });
  });

  it('says nothing of a file that the program is still writing, and names one that only looks like it', async () => {
    const made = await makeWith(NOTHING_HIDDEN, { [`${HOME}/memory/people.md.2189415.tmp`]: 'half', [`${HOME}/memory/my.tmp`]: 'x', [`${HOME}/memory/a.1.tmp.png`]: 'x' });

    expect(made.leftOut).toEqual([
      { path: 'memory/a.1.tmp.png', why: 'not-in-list' },
      { path: 'memory/my.tmp', why: 'not-in-list' },
    ]);
  });

  it('stops when the folder cannot be listed again', async () => {
    let lists = 0;
    const { deps } = backupWorld({
      fault: ({ act, path }) => {
        if (act !== 'list' || path !== `${HOME}/memory`) return;
        lists += 1;
        return lists === 2 ? 'read-failed' : undefined;
      },
    });

    expect(await createBackup(deps)({ cloudOk: false })).toMatchObject({ ok: false, error: { cause: 'read-failed' } });
  });
});
