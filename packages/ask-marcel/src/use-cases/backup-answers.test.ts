import { describe, expect, it } from 'bun:test';
import type { BackupWorld } from '../test-helpers/backup-world.ts';
import { backupWorld, bookOf, HOME, PLAN, WORK } from '../test-helpers/backup-world.ts';
import { createBackup } from './backup.ts';

// The edges of `backup.test.ts`: what the answer says, word for word, and what it does not say.
const FILE = `${WORK}/backups/ask-marcel-backup-2026-12-08-1615.zip`;
const make = async ({ deps }: BackupWorld): Promise<unknown> => {
  const made = await createBackup(deps)({ cloudOk: false });
  return made.ok ? made.value : made.error;
};

describe('the answer after a backup', () => {
  it('names no cloud for a folder that is in none', async () => {
    expect(await make(backupWorld())).not.toHaveProperty('cloud');
  });

  it('does not see a password that only two fields of an item together would make', async () => {
    const [item] = (JSON.parse(bookOf([1, 'open', 'The password: '])) as { readonly items: ReadonlyArray<object> }).items;
    const book = (fields: object): string => `${JSON.stringify({ nextId: 2, items: [{ ...item, ...fields }] })}\n`;
    const world = (fields: object): BackupWorld => backupWorld({ texts: { [`${HOME}/items.json`]: book(fields) } });

    expect(await make(world({ who: 'Sunflower7!' }))).not.toHaveProperty('itemsWithKey');
    expect(await make(world({ who: 'The password: Sunflower7!' }))).toMatchObject({ itemsWithKey: [1] });
  });
});

describe('the zip of a backup', () => {
  it('is no backup when it is a right zip with fewer files, and the answer says so', async () => {
    const other = backupWorld();
    for (const path of [`${WORK}/${PLAN}`, `${HOME}/plugins-off/boards.md`]) other.disk.bytes.delete(path);
    await make(other);
    const zip = other.disk.bytes.get(FILE) ?? new Uint8Array();
    const world = backupWorld({
      fault: ({ act, path }, disk) => {
        if (act === 'read' && path.endsWith('.part')) disk.set(path, zip);
      },
    });

    expect(zip.length).toBeGreaterThan(0);
    expect(await make(world)).toEqual({
      step: 'backup',
      cause: 'not-the-same',
      message: 'the zip was read again and is not right: the files in the zip are not the ones of the work folder. No backup was made.',
    });
    expect(world.disk.bytes.has(FILE)).toBe(false);
  });

  it('says that the disk is full only when it is full', async () => {
    const world = backupWorld({ fault: ({ act }) => (act === 'create' ? 'write-failed' : undefined) });

    expect(await make(world)).toEqual({ step: 'backup', cause: 'write-failed', message: `cannot write ${FILE}: write-failed ${FILE}.part. No backup was made` });
  });

  it('takes the last of a hundred names for one minute', async () => {
    const tried: string[] = [];
    const world = backupWorld({
      fault: ({ act, path }) => {
        if (act !== 'create' || !path.endsWith('.part')) return;
        tried.push(path);
        return tried.length < 100 ? 'taken' : undefined;
      },
    });

    expect(await make(world)).toMatchObject({ made: true, file: FILE.replace('.zip', '-100.zip') });
  });
});
