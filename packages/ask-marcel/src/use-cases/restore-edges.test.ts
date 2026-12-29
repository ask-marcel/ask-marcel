import { describe, expect, it } from 'bun:test';
import { MOST_BACKUP_BYTES } from '../domain/backup-file.ts';
import { ANSWERS_FILE, answersText, parseAnswers } from '../domain/new-places.ts';
import { err } from '../domain/result.ts';
import { HOME, WORK } from '../test-helpers/backup-world.ts';
import type { RestoreWorld } from '../test-helpers/restore-world.ts';
import { dataOn, IN_ZIP, restore, restoreWorld, ZIP, zipOf } from '../test-helpers/restore-world.ts';

const worldWith = (change: Partial<RestoreWorld['deps']['plain']>): RestoreWorld => {
  const { disk, deps } = restoreWorld();
  return { disk, deps: { ...deps, plain: { ...deps.plain, ...change } } };
};

describe('a restore', () => {
  it('reads a zip that is a little larger than the files of the largest backup', async () => {
    const { plain } = restoreWorld().deps;
    const asked: number[] = [];
    const read: typeof plain.read = async (path, most) => {
      if (path === ZIP) asked.push(most);
      return plain.read(path, most);
    };

    expect(await restore(worldWith({ read }), { apply: false })).toMatchObject({ applied: false });
    expect(asked).toHaveLength(1);
    expect(asked[0]).toBeGreaterThan(MOST_BACKUP_BYTES);
  });

  it('stops when the work folder cannot be found, and changes nothing', async () => {
    const world = worldWith({ realOf: async () => err({ kind: 'not-found', message: 'not found' }) });
    const before = dataOn(world.disk);
    for (const apply of [false, true])
      expect(await restore(world, { apply })).toMatchObject({ cause: 'not-found', message: expect.stringContaining(`there is no folder ${WORK}`) });
    expect(dataOn(world.disk)).toEqual(before);
  });

  it('puts the answers on new places back byte for byte when the file that is here now is damaged', async () => {
    const answers = answersText({ ...parseAnswers(''), answers: new Map([['team:t1', 'no']]) });
    const other = ` ${answers}\n\n`;
    const world = restoreWorld({ texts: { [`${HOME}/${ANSWERS_FILE}`]: '{"version":1' } }, {}, zipOf({ ...IN_ZIP, [ANSWERS_FILE]: other }));

    expect(await restore(world)).toMatchObject({ applied: true });
    expect(world.disk.text(`${HOME}/${ANSWERS_FILE}`)).toBe(other);
  });
});
