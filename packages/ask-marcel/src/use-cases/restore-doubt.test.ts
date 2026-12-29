import { describe, expect, it } from 'bun:test';
import { HOME } from '../test-helpers/backup-world.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { RestoreWorld } from '../test-helpers/restore-world.ts';
import { dataOn, restore, restoreWorld, settle } from '../test-helpers/restore-world.ts';

// A restore changes nothing while the disk does not say what is there, or while its own mark is not in order.
const MARK = `${HOME}/restore-pending.json`;
const BASE = 'archive/restore-2026-12-08T07-15-00';
const SWAP = { path: 'items.json', was: true, comes: true };
const markOf = (change: object): Readonly<Record<string, string>> => ({ [MARK]: JSON.stringify({ base: BASE, swaps: [SWAP], ...change }) });
const worldAt = (act: string, path: string, texts: Readonly<Record<string, string>> = {}, logger = createLoggerFake()): RestoreWorld =>
  restoreWorld({ texts, fault: (call) => (call.act === act && call.path === path ? 'unreadable' : undefined) }, { logger });

describe('the way back of a stopped restore', () => {
  it('does not start with a mark that cannot be read, or that has a list where a name must be', async () => {
    const lists = [markOf({ base: [BASE] }), markOf({ swaps: [{ ...SWAP, path: ['items.json'] }] })];
    for (const world of [worldAt('read', MARK, markOf({})), ...lists.map((texts) => restoreWorld({ texts }))]) {
      const before = dataOn(world.disk);

      expect(await settle(world)).toMatchObject({ cause: 'invalid-state' });
      expect(dataOn(world.disk)).toEqual(before);
    }
  });

  it('is not told in the log as done when it stops', async () => {
    const logger = createLoggerFake();
    const old = `${HOME}/${BASE}/old/items.json`;
    const world = worldAt('rename', old, { ...markOf({}), [old]: '{}' }, logger);

    expect(await settle(world)).toMatchObject({ cause: 'unreadable' });
    expect(logger.calls).toEqual([]);
  });
});

describe('a restore on a disk that does not say what is there', () => {
  it('stops at the present data, before its backup, and changes nothing', async () => {
    for (const apply of [false, true]) {
      const world = worldAt('list', HOME);
      const before = dataOn(world.disk);

      expect(await restore(world, { apply })).toEqual({ step: 'backup', cause: 'unreadable', message: `unreadable ${HOME}. No backup was made` });
      expect(dataOn(world.disk)).toEqual(before);
    }
  });

  it('stops at an old file that it cannot look at, and names it', async () => {
    const world = worldAt('exists', `${HOME}/runs`);
    const before = dataOn(world.disk);

    expect(await restore(world)).toMatchObject({ cause: 'unreadable', message: expect.stringContaining(`cannot look at ${HOME}/runs: unreadable`) });
    expect(dataOn(world.disk)).toEqual(before);
  });
});
