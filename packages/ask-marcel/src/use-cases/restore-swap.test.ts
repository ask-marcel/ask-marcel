import { describe, expect, it } from 'bun:test';
import { HOME, PLUGIN, WORK } from '../test-helpers/backup-world.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { recordTexts } from '../test-helpers/record-world.ts';
import type { RestoreWorld } from '../test-helpers/restore-world.ts';
import { ARCHIVE, dataOn, IN_ZIP, restore, restoreWorld, settle, zipOf } from '../test-helpers/restore-world.ts';

const TEXTS = { [`${HOME}/plugins/tickets.md`]: 'my own', [`${HOME}/people-state.json`]: '{}', [`${HOME}/runs/a/b.json`]: '{}' };
const RECORDS = await recordTexts();
const MARK = `${HOME}/restore-pending.json`;
const before = dataOn(restoreWorld({ texts: TEXTS }).disk);

const CHANGES = new Set(['create', 'rename', 'remove', 'write']);
// A world that is killed at its change number `at`, before the change or right after it. `calls` counts the changes.
const killedAt = (at: number, texts: Readonly<Record<string, string>> = TEXTS, zip = zipOf(IN_ZIP)): RestoreWorld & { readonly wake: () => void; readonly calls: () => number } => {
  let [calls, isAwake] = [0, false];
  const world = restoreWorld(
    {
      texts,
      fault: ({ act }) => {
        if (isAwake || !CHANGES.has(act)) return;
        calls += 1;
        if (calls === at) throw new Error('killed');
      },
    },
    {},
    zip
  );
  return {
    ...world,
    calls: () => calls,
    wake: () => {
      isAwake = true;
    },
  };
};
const killed = async (work: Promise<unknown>): Promise<unknown> => {
  try {
    return await work;
  } catch {
    return 'killed';
  }
};
const pathsOn = ({ disk }: RestoreWorld): ReadonlyArray<string> => disk.bytes.keys().toArray();
// Another program has the items open for this many tries.
const heldFor = (times: number): RestoreWorld => {
  let left = times;
  return restoreWorld({
    texts: TEXTS,
    fault: ({ act, path }) => {
      if (left === 0 || act !== 'rename' || path !== `${HOME}/items.json`) return;
      left -= 1;
      return 'in-use';
    },
  });
};

describe('a restore that is stopped in the middle', () => {
  it.each([
    ['in place of a file', TEXTS, IN_ZIP],
    ['with a plugin that was not here', {}, IN_ZIP],
    ['with the records of the tables', { ...TEXTS, [`${HOME}/people-apart.json`]: '{}' }, { ...IN_ZIP, ...RECORDS }],
  ])('at any change, %s, leaves the old data whole, or the new data whole, after the next command starts', async (_name, texts, inZip) => {
    const zip = zipOf(inZip);
    const whole = killedAt(0, texts, zip);
    const old = dataOn(whole.disk);
    await restore(whole);
    const after = dataOn(whole.disk);
    const ends: string[] = [];
    for (let at = 1; at <= whole.calls(); at += 1) {
      const world = killedAt(at, texts, zip);
      expect(await killed(restore(world))).toBe('killed');
      world.wake();
      expect(await settle(world)).toBe(true);
      const data = dataOn(world.disk);
      expect([old, after]).toContainEqual(data);
      ends.push(Bun.deepEquals(data, after) ? 'new' : 'old');
      expect(await restore(world)).toMatchObject({ applied: true });
      expect(dataOn(world.disk)).toEqual(after);
    }

    // The way back is taken for each stop but the ones after the mark is gone.
    expect(whole.calls()).toBeGreaterThan(20);
    expect(ends.indexOf('new')).toBe(ends.length - 1);
  });

  it('and stopped again on the way back, still comes back', async () => {
    const whole = killedAt(0);
    await restore(whole);
    const seed = killedAt(whole.calls() - 1);
    await killed(restore(seed));
    const left = new Map(seed.disk.bytes);
    expect(left.has(MARK)).toBe(true);
    // The disk as the stopped restore left it, killed again at a change of the way back.
    const stoppedAgain = (at: number): ReturnType<typeof killedAt> => {
      const world = killedAt(at);
      world.disk.bytes.clear();
      for (const [path, data] of left) world.disk.bytes.set(path, data);
      return world;
    };
    const back = stoppedAgain(0);
    await settle(back);
    for (let at = 1; at <= back.calls(); at += 1) {
      const world = stoppedAgain(at);
      expect(await killed(settle(world))).toBe('killed');
      world.wake();
      expect(await settle(world)).toBe(true);
      expect(dataOn(world.disk)).toEqual(before);
    }
    expect(back.calls()).toBeGreaterThan(15);
  });

  it('by a file that does not move puts each old file back at once, and says so', async () => {
    const world = restoreWorld({ texts: TEXTS, fault: ({ act, path }) => (act === 'rename' && path === `${HOME}/plugins/tickets.md` ? 'rename-failed' : undefined) });

    expect(await restore(world)).toEqual({
      step: 'backup restore',
      cause: 'rename-failed',
      message: `cannot move ${HOME}/plugins/tickets.md: rename-failed ${HOME}/plugins/tickets.md. Nothing is changed: the old files are at their place again`,
    });
    expect(dataOn(world.disk)).toEqual(before);
    expect(pathsOn(world).filter((path) => path.startsWith(`${HOME}/archive`))).toEqual([]);
  });

  it('waits for a file that another program has open for a moment, and not for ever', async () => {
    expect(await restore(heldFor(4))).toMatchObject({ applied: true });
    expect(await restore(heldFor(5))).toMatchObject({ cause: 'in-use' });
  });

  it('names the folder of the old files when the way back stops too, and the next command ends the way back', async () => {
    let isStuck = true;
    const stuck = new Set([`${HOME}/plugins/tickets.md`, `${ARCHIVE}/old/items.json`]);
    const world = restoreWorld({ texts: TEXTS, fault: ({ act, path }) => (isStuck && act === 'rename' && stuck.has(path) ? 'in-use' : undefined) });

    expect(await restore(world)).toMatchObject({ cause: 'in-use', message: expect.stringContaining(`The old files are in ${ARCHIVE}/old. The next command`) });
    expect(await settle(world)).toMatchObject({ step: 'backup restore', cause: 'in-use' });
    isStuck = false;
    expect(await settle(world)).toBe(true);
    expect(dataOn(world.disk)).toEqual(before);
  });

  it('by a folder that cannot be made, or a file that does not move, tries no second time', async () => {
    const noFolder = restoreWorld({ texts: TEXTS, fault: ({ act, path }) => (act === 'create' && path === `${ARCHIVE}/old` ? 'write-failed' : undefined) });
    let tries = 0;
    const noMove = restoreWorld({
      texts: TEXTS,
      fault: ({ act, path }) => {
        if (act !== 'rename' || path !== `${HOME}/items.json`) return;
        tries += 1;
        return 'rename-failed';
      },
    });

    expect(await restore(noFolder)).toMatchObject({ cause: 'write-failed', message: expect.stringContaining('the old files are at their place again') });
    expect(dataOn(noFolder.disk)).toEqual(before);
    expect(await restore(noMove)).toMatchObject({ cause: 'rename-failed' });
    expect(tries).toBe(1);
  });

  it('stays stopped while the disk does not say what is there, and removes nothing', async () => {
    const seed = killedAt(0);
    await restore(seed);
    const mark = JSON.stringify({ base: 'archive/restore-2026-12-08T07-15-00', swaps: [{ path: 'items.json', was: true, comes: true }] });
    for (const path of [`${HOME}/items.json`, `${ARCHIVE}/old/items.json`, `${ARCHIVE}/new/items.json`]) {
      const world = restoreWorld({
        texts: { ...Object.fromEntries(seed.disk.bytes.entries().map(([name, data]) => [name, new TextDecoder().decode(data)])), [MARK]: mark },
        fault: (call) => (call.act === 'exists' && call.path === path ? 'unreadable' : undefined),
      });

      expect(await settle(world)).toMatchObject({ message: `cannot look at ${path}: unreadable ${path}` });
      expect(world.disk.text(MARK)).toBe(mark);
      expect(world.disk.text(`${ARCHIVE}/old/items.json`)).toBeDefined();
    }
  });

  it('is told in the log, with a count only', async () => {
    const logger = createLoggerFake();
    const world = restoreWorld({ texts: { [MARK]: '{"base":"archive/restore-1","swaps":[]}' } }, { logger });

    expect(await settle(world)).toBe(true);
    expect(logger.calls).toEqual([{ level: 'warn', event: 'restore.undone', meta: { files: 0 } }]);
  });

  it('keeps its mark when the mark cannot be removed, and the next command tries again', async () => {
    const world = restoreWorld({ texts: TEXTS, fault: ({ act, path }) => (act === 'remove' && path === MARK ? 'remove-failed' : undefined) });

    expect(await restore(world)).toMatchObject({ cause: 'remove-failed', message: expect.stringContaining('The next command of Ask Marcel tries the way back again') });
    const { 'restore-pending.json': mark, ...data } = dataOn(world.disk);
    expect(mark).toBeDefined();
    expect(data).toEqual(before);
  });

  it('with no place for its mark changes nothing', async () => {
    const world = restoreWorld({ texts: TEXTS, fault: ({ act, path }) => (act === 'write' && path === MARK ? 'write-failed' : undefined) });

    expect(await restore(world)).toMatchObject({ cause: 'write-failed', message: expect.stringContaining('Nothing is changed') });
    expect(dataOn(world.disk)).toEqual(before);
  });
});

describe('the start of a command', () => {
  it('does nothing with no mark, and does not take the lock for it', async () => {
    const world = restoreWorld(
      {},
      {
        alone: async () => {
          throw new Error('not asked for');
        },
      }
    );

    expect(await settle(world)).toBe(true);
  });

  it.each([
    '{"base":',
    '{"base":"../..","swaps":[]}',
    '{"base":"archive/restore-1/../..","swaps":[]}',
    '{"base":"memory","swaps":[]}',
    '{"base":"x/archive/restore-1","swaps":[]}',
    '{"base":"archive/restore-1","swaps":[{"path":"plugins/a/../../b","was":true,"comes":true}]}',
    '{"base":"archive/restore-1","swaps":[{"path":"a.md","was":true,"comes":1}]}',
    '{"base":"archive/restore-1","swaps":[{"path":"a.md","was":true,"comes":true},{}]}',
    '{"base":"archive/restore-1","swaps":[{"path":"items.json","was":1,"comes":true}]}',
    '{"base":"archive/restore-1","swaps":[{"path":"../../a.md","was":true,"comes":true}]}',
  ])('stops for a mark that no restore wrote, and removes nothing: %s', async (text) => {
    const world = restoreWorld({ texts: { [MARK]: text, [`${WORK}/a.md`]: PLUGIN } });
    const files = pathsOn(world);

    expect(await settle(world)).toMatchObject({ cause: 'invalid-state', message: expect.stringContaining(MARK) });
    expect(pathsOn(world)).toEqual(files);
  });

  it('goes on when the other start came to its end in the meantime', async () => {
    const { disk, deps } = restoreWorld({ texts: { [MARK]: '{}' } });
    const world = {
      disk,
      deps: {
        ...deps,
        alone: async <T>(work: () => Promise<T>) => {
          disk.bytes.delete(MARK);
          return work();
        },
      },
    };

    expect(await settle(world)).toBe(true);
  });
});
