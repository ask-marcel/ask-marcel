import { describe, expect, it } from 'bun:test';
import { readBackup } from '../domain/backup-file.ts';
import { answersText, parseAnswers } from '../domain/new-places.ts';
import { backupWorld, HOME } from '../test-helpers/backup-world.ts';
import { ARCHIVE, IN_ZIP, restore, restoreWorld, zipOf } from '../test-helpers/restore-world.ts';
import { createBackup } from './backup.ts';

// The answers of the owner on new places, in a backup and back.
const FILE = 'new-places.json';
const answered = (id: string): string => answersText({ ...parseAnswers(''), answers: new Map([[id, 'no']]) });
const backupWith = async (text: string): Promise<{ readonly text: string | undefined; readonly leftOut: unknown }> => {
  const { disk, deps } = backupWorld({ texts: { [`${HOME}/${FILE}`]: text } });
  const made = await createBackup(deps)({ cloudOk: false });
  if (!made.ok || !made.value.made) throw new Error('no backup');
  const read = readBackup(disk.bytes.get(made.value.file) ?? new Uint8Array());
  if (!read.ok) throw new Error(read.error);
  const file = read.value.files.find(({ path }) => path === FILE);
  return { text: file && new TextDecoder().decode(file.data), leftOut: made.value.leftOut };
};

describe('the answers on new places', () => {
  it('go into a backup as they are', async () => {
    expect(await backupWith(answered('g1'))).toEqual({ text: answered('g1'), leftOut: [] });
  });

  it.each(['{"version":1', '{"version":2,"answers":{}}', '{"version":1}', '{"version":1,"answers":null}', '{"version":1,"answers":["g1"]}'])(
    'stay out, and are named, when the file is damaged: %s',
    async (text) => {
      expect(await backupWith(text)).toEqual({ text: undefined, leftOut: [{ path: FILE, why: 'damaged' }] });
    }
  );

  it('come back with a restore, and the ones from before go to the archive', async () => {
    const world = restoreWorld({ texts: { [`${HOME}/${FILE}`]: answered('g2') } }, {}, zipOf({ ...IN_ZIP, [FILE]: answered('g1') }));

    expect(await restore(world)).toMatchObject({ applied: true });
    expect(world.disk.text(`${HOME}/${FILE}`)).toBe(answered('g1'));
    expect(world.disk.text(`${ARCHIVE}/old/${FILE}`)).toBe(answered('g2'));
  });

  it('that are here now stay when the zip has none, or a damaged file', async () => {
    for (const zip of [IN_ZIP, { ...IN_ZIP, [FILE]: '{"version":1' }]) {
      const world = restoreWorld({ texts: { [`${HOME}/${FILE}`]: answered('g2') } }, {}, zipOf(zip));

      expect(await restore(world)).toMatchObject({ applied: true });
      expect(world.disk.text(`${HOME}/${FILE}`)).toBe(answered('g2'));
    }
  });
});
