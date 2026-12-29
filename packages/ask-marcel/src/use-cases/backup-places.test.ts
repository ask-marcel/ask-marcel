import { describe, expect, it } from 'bun:test';
import { readBackup } from '../domain/backup-file.ts';
import type { Answers } from '../domain/new-places.ts';
import { answersText, parseAnswers } from '../domain/new-places.ts';
import { backupWorld, HOME } from '../test-helpers/backup-world.ts';
import { ARCHIVE, dataOn, IN_ZIP, restore, restoreWorld, SAFETY, zipOf } from '../test-helpers/restore-world.ts';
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

  it('come back with a restore, together with the ones that are here now: the present one wins', async () => {
    const all = (answers: Answers['answers'], id: string): string =>
      answersText({ firstLookTold: `look ${id}`, answers, told: new Set([id]), inPlan: new Map([[id, '2026-12-08']]), names: new Map([[id, 'Budget']]) });
    const old = all(
      new Map([
        ['team:t1', 'yes'],
        ['group:g1', 'no'],
      ]),
      'a'
    );
    const present = all(
      new Map([
        ['team:t1', 'no'],
        ['plan:p1', 'no'],
      ]),
      'b'
    );
    const world = restoreWorld({ texts: { [`${HOME}/${FILE}`]: present } }, {}, zipOf({ ...IN_ZIP, [FILE]: old }));

    expect(await restore(world)).toMatchObject({ applied: true });
    expect(JSON.parse(world.disk.text(`${HOME}/${FILE}`) ?? '')).toEqual({
      version: 1,
      firstLookTold: 'look b',
      answers: { 'team:t1': 'no', 'group:g1': 'no', 'plan:p1': 'no' },
      told: ['a', 'b'],
      inPlan: { a: '2026-12-08', b: '2026-12-08' },
      names: { a: 'Budget', b: 'Budget' },
    });
    expect(world.disk.text(`${ARCHIVE}/old/${FILE}`)).toBe(present);
  });

  it('come back as they are when none is here, or a damaged file, which goes to the archive', async () => {
    const zip = zipOf({ ...IN_ZIP, [FILE]: answered('g1') });
    const [empty, damaged] = [restoreWorld({}, {}, zip), restoreWorld({ texts: { [`${HOME}/${FILE}`]: '{"version":1' } }, {}, zip)];
    for (const world of [empty, damaged]) {
      expect(await restore(world)).toMatchObject({ applied: true });
      expect(world.disk.text(`${HOME}/${FILE}`)).toBe(answered('g1'));
    }
    expect(damaged.disk.text(`${ARCHIVE}/old/${FILE}`)).toBe('{"version":1');
  });

  it('stop a restore when the disk does not give the present ones, and nothing changes', async () => {
    const path = `${HOME}/${FILE}`;
    // Right after the backup of the present data.
    const world = restoreWorld(
      { texts: { [path]: answered('g2') }, fault: (call, disk) => (call.act === 'read' && call.path === path && disk.has(SAFETY) ? 'unreadable' : undefined) },
      {},
      zipOf({ ...IN_ZIP, [FILE]: answered('g1') })
    );
    const before = dataOn(world.disk);

    expect(await restore(world)).toMatchObject({ step: 'backup restore', cause: 'unreadable', message: expect.stringContaining('Nothing is changed') });
    expect(dataOn(world.disk)).toEqual(before);
  });

  it('that are here now stay when the zip has none, or a damaged file', async () => {
    for (const zip of [IN_ZIP, { ...IN_ZIP, [FILE]: '{"version":1' }]) {
      const world = restoreWorld({ texts: { [`${HOME}/${FILE}`]: answered('g2') } }, {}, zipOf(zip));

      expect(await restore(world)).toMatchObject({ applied: true });
      expect(world.disk.text(`${HOME}/${FILE}`)).toBe(answered('g2'));
    }
  });
});
