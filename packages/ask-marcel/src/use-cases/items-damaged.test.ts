import { describe, expect, it } from 'bun:test';
import { parseItemBook, renderItemBook } from '../domain/items.ts';
import { bookOf, HOME, WORK } from '../test-helpers/backup-world.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { PlainDiskSeed } from '../test-helpers/plain-disk.ts';
import type { RestoreWorld } from '../test-helpers/restore-world.ts';
import { dataOn, restoreWorld, zipOf } from '../test-helpers/restore-world.ts';
import type { Alone } from './alone.ts';
import { createItemsDamaged } from './items-damaged.ts';

const [ITEMS, MARK, BACKUPS] = [`${HOME}/items.json`, `${HOME}/look-back.json`, `${WORK}/backups`];
const KEPT = `${HOME}/items-damaged-2026-12-08T07-15-00.json`;
const AT = '2026-12-08T07:15:00.000Z';
const textOf = (...items: ReadonlyArray<readonly [number, string, string]>): string => {
  const book = parseItemBook(bookOf(...items));
  return book.ok ? renderItemBook(book.value) : '';
};
const WHOLE = textOf([1, 'open', 'Send the offer'], [2, 'done', 'Call Contoso'], [3, 'open', 'Read the contract']);
const CUT = WHOLE.slice(0, WHOLE.indexOf('Read the contract'));
const RESCUED = WHOLE.slice(0, WHOLE.indexOf(',\n    {\n      "id": 3')).concat('\n  ]\n}\n');
const SEEN = {
  file: ITEMS,
  damaged: `cannot read the items in ${ITEMS}: the file is damaged or cut`,
  readable: { all: 2, open: 1 },
  lost: 1,
  lostAtLeast: false,
  renumbered: [],
};
const MARK_TEXT = `${JSON.stringify({ at: AT, kept: KEPT })}\n`;
const OPEN_RUN = { [`${HOME}/open-plan.json`]: JSON.stringify({ at: '2026-12-08T06:15:00.000Z', startedAt: null }) };

type Fault = NonNullable<PlainDiskSeed['fault']>;
const damagedWorld = (seed: PlainDiskSeed = {}, change: Parameters<typeof restoreWorld>[1] = {}): RestoreWorld =>
  restoreWorld({ ...seed, texts: { [ITEMS]: CUT, ...seed.texts } }, change);
const start = async ({ deps }: RestoreWorld, apply = true): Promise<unknown> => {
  const done = await createItemsDamaged(deps)(apply);
  return done.ok ? done.value : done.error;
};
type Call = Parameters<Fault>[0];
const faultOf = (call: Call, act: string, path: string, kind: string): string | undefined => (call.act === act && call.path === path ? kind : undefined);

describe('a damaged item file, before the yes', () => {
  it('shows what can still be read and what is lost, and changes nothing', async () => {
    const world = damagedWorld();
    const before = new Map(world.disk.bytes);

    expect(await start(world, false)).toEqual({ applied: false, ...SEEN, backup: null, backupsUnread: [], runOpen: false });
    expect(world.disk.bytes).toEqual(before);
    expect(await start(damagedWorld({ texts: OPEN_RUN }), false)).toMatchObject({ runOpen: true });
  });

  it('names the newest backup with an item, by the day in the zip and with any name', async () => {
    const withItem = { 'items.json': bookOf([1, 'open', 'Send the offer'], [2, 'done', 'Call Contoso']) };
    const texts = {
      [`${BACKUPS}/ask-marcel-backup-2026-12-05-0900.zip`]: zipOf(withItem, { at: new Date('2026-12-01T07:15:00Z') }),
      [`${BACKUPS}/Before the trip.ZIP`]: zipOf(withItem, { at: new Date('2026-12-02T07:15:00Z') }),
      [`${BACKUPS}/no-items.zip`]: zipOf({ 'memory/profile.md': 'x' }, { at: new Date('2026-12-06T07:15:00Z') }),
      [`${BACKUPS}/empty.zip`]: zipOf({ 'items.json': '{"nextId":1,"items":[]}' }, { at: new Date('2026-12-07T07:15:00Z') }),
      [`${BACKUPS}/notes.txt`]: 'x',
    };

    expect(await start(damagedWorld({ texts }), false)).toMatchObject({
      backup: { file: `${BACKUPS}/Before the trip.ZIP`, at: '2026-12-02T07:15:00.000Z', days: 6, items: { all: 2, open: 1 } },
      backupsUnread: [],
    });
  });

  it('names each backup that cannot be read, and if another try can help', async () => {
    const [broken, cut, busy, gone, link] = ['broken', 'cut', 'busy', 'gone', 'link'].map((name) => `${BACKUPS}/${name}.zip`) as [string, string, string, string, string];
    const texts = { [broken]: 'no zip', [cut]: zipOf({ 'items.json': '{"nextId":' }), [busy]: 'x', [gone]: 'x' };
    const fault: Fault = ({ act, path }) => (act === 'read' ? { [busy]: 'read-failed', [gone]: 'not-found' }[path] : undefined);
    const shown = (await start(damagedWorld({ texts, links: { [link]: '/media/a.zip' }, fault }), false)) as { readonly backupsUnread: ReadonlyArray<object> };

    expect(shown).toMatchObject({ backup: null });
    expect(shown.backupsUnread).toEqual([
      { file: broken, reason: expect.stringContaining(broken), isLater: false },
      { file: cut, reason: expect.stringContaining('the items in it cannot be read'), isLater: false },
      { file: busy, reason: `cannot read ${busy}: read-failed ${busy}`, isLater: true },
      { file: link, reason: `cannot read ${link}: not-plain ${link}`, isLater: false },
    ]);
  });

  it('looks through a link of the backup folder, and names a folder that cannot be listed', async () => {
    const zip = zipOf({ 'items.json': bookOf([1, 'open', 'Send the offer']) });
    const linked = damagedWorld({ texts: { '/media/disk/old.zip': zip, [`${BACKUPS}/old.zip`]: zip }, links: { [BACKUPS]: '/media/disk' } });

    expect(await start(linked, false)).toMatchObject({ backup: { file: `${BACKUPS}/old.zip` } });
    const closed = damagedWorld({ texts: { [`${BACKUPS}/a.zip`]: zip }, fault: (call) => faultOf(call, 'list', BACKUPS, 'read-failed') });
    expect(await start(closed, false)).toMatchObject({ backup: null, backupsUnread: [{ file: BACKUPS, reason: `read-failed ${BACKUPS}`, isLater: true }] });
  });
});

describe('the yes to keep what can be read', () => {
  it('keeps the damaged file under a new name, writes the mark and the list, and leaves all else, also the cursor', async () => {
    const logger = createLoggerFake();
    const world = damagedWorld({ texts: { [`${HOME}/pending-run.json`]: '{"run":"x"}' } }, { logger });
    const before = dataOn(world.disk);

    expect(await start(world)).toEqual({ applied: true, ...SEEN, kept: KEPT, lookBack: true });
    expect(dataOn(world.disk)).toEqual({ ...before, 'items.json': RESCUED, 'items-damaged-2026-12-08T07-15-00.json': CUT, 'look-back.json': MARK_TEXT });
    expect(logger.calls).toContainEqual({ level: 'info', event: 'items.rescued', meta: { readable: 2, lost: 1, renumbered: 0, lookBack: true } });
    expect(await start(world)).toMatchObject({ cause: 'not-damaged' });
  });

  it('writes no mark when nothing was lost, and one when the start of the file is gone', async () => {
    const wrong = damagedWorld({ texts: { [ITEMS]: WHOLE.replace('"nextId": 4', '"nextId": "4"') } });
    expect(await start(wrong)).toMatchObject({ readable: { all: 3, open: 2 }, lost: 0, lookBack: false });
    expect([wrong.disk.text(ITEMS), wrong.disk.text(MARK)]).toEqual([WHOLE, undefined]);

    const empty = damagedWorld({ texts: { [ITEMS]: '' } });
    expect(await start(empty)).toMatchObject({ readable: { all: 0, open: 0 }, lost: 0, lostAtLeast: true, lookBack: true });
    expect(empty.disk.text(ITEMS)).toBe(renderItemBook({ nextId: 1, items: [] }));
  });

  it('writes over no file, and keeps the bytes that are no text', async () => {
    const data = new Uint8Array([0, 255, 254, 1]);
    const world = damagedWorld({ texts: { [ITEMS]: data, [KEPT]: 'an older one' } });
    const second = KEPT.replace('.json', '-2.json');

    expect(await start(world)).toMatchObject({ kept: second });
    expect(world.disk.text(KEPT)).toBe('an older one');
    expect(world.disk.bytes.get(second)).toEqual(data);
  });

  it('goes on past a backup that is broken', async () => {
    expect(await start(damagedWorld({ texts: { [`${BACKUPS}/a.zip`]: 'no zip' } }))).toMatchObject({ applied: true });
  });

  it('reads the file again under the lock, and leaves one that is good again', async () => {
    const world = damagedWorld();
    const alone: Alone = async (work) => {
      world.disk.put(ITEMS, WHOLE);
      return work();
    };

    expect(await start({ ...world, deps: { ...world.deps, alone } })).toMatchObject({ step: 'items', cause: 'not-damaged' });
    expect(world.disk.text(ITEMS)).toBe(WHOLE);
  });
});

const refused = async (seed: PlainDiskSeed, apply = true): Promise<unknown> => {
  const world = damagedWorld(seed);
  const before = new Map(world.disk.bytes);
  const answer = await start(world, apply);
  expect(world.disk.bytes).toEqual(before);
  return answer;
};
const FULL = 'the disk is full. Make room on it, then start the same command again. Nothing is changed';

const answerWith = async (message: string): Promise<unknown> => {
  const alone: Alone = async () => ({ ok: false, error: { step: 'backup restore', cause: 'failed', message } });
  return start(damagedWorld({}, { alone }));
};

describe('a start that changes nothing', () => {
  it('says what is there when there is no damaged file', async () => {
    for (const apply of [false, true]) {
      const world = damagedWorld();
      world.disk.bytes.delete(ITEMS);
      expect(await start(world, apply)).toEqual({
        step: 'items',
        cause: 'no-items',
        message: `there is no file ${ITEMS}: no open work was written in this folder yet, or the file was deleted. Nothing is changed`,
      });
      world.disk.put(`${ITEMS}/a.txt`, 'x');
      expect(await start(world, apply)).toEqual({
        step: 'items',
        cause: 'not-a-file',
        message: `${ITEMS} is a folder, and the open work must be a file: move this folder to another place. Nothing is changed`,
      });
      expect(await refused({ texts: { [ITEMS]: WHOLE } }, apply)).toEqual({
        step: 'items',
        cause: 'not-damaged',
        message: `the open work in ${ITEMS} can be read, so there is nothing to repair. Nothing is changed`,
      });
    }
  });

  it('while a run is open, or a backup cannot be read now', async () => {
    expect(await refused({ texts: OPEN_RUN })).toEqual({
      step: 'items',
      cause: 'run-open',
      message: 'a run of Ask Marcel is open in this folder. End it, or wait two hours after its start, then try again. Nothing is changed',
    });
    const zip = `${BACKUPS}/a.zip`;
    expect(await refused({ texts: { [zip]: 'x' }, fault: (call) => faultOf(call, 'read', zip, 'read-failed') })).toEqual({
      step: 'items',
      cause: 'backup-unread',
      message: `a backup cannot be read now: ${zip} (cannot read ${zip}: read-failed ${zip}). Try again, or move it out of ${BACKUPS}. Nothing is changed`,
    });
  });

  it('when each name for the copy is taken', async () => {
    const names = [KEPT, ...Array.from({ length: 99 }, (_, at) => `${KEPT.slice(0, -'.json'.length)}-${at + 2}.json`)];
    const texts = Object.fromEntries(names.map((name) => [name, 'x']));

    expect(await refused({ texts })).toMatchObject({
      cause: 'taken',
      message: `each new name for the damaged file is taken in ${HOME}. Nothing is changed`,
    });
  });

  it.each([
    ['the file cannot be looked at', 'exists', ITEMS, 'failed', `cannot look at ${ITEMS}: failed ${ITEMS}. Nothing is changed`],
    ['the computer does not give the file', 'read', ITEMS, 'read-failed', `cannot read ${ITEMS}: read-failed ${ITEMS}. Nothing is changed`],
    ['the copy is not written', 'create', KEPT, 'write-failed', `cannot write ${KEPT}: write-failed ${KEPT}. Nothing is changed`],
    ['the disk is full at the copy', 'create', KEPT, 'disk-full', `cannot write ${KEPT}: ${FULL}`],
    ['the mark is not written', 'write', MARK, 'write-failed', `cannot write ${MARK}: write-failed ${MARK}. Nothing is changed`],
    ['the list is not written', 'write', ITEMS, 'write-failed', `cannot write ${ITEMS}: write-failed ${ITEMS}. Nothing is changed`],
  ])('when %s', async (_name, act, path, cause, message) => {
    expect(await refused({ fault: (call) => faultOf(call, act, path, cause) })).toEqual({ step: 'items', cause, message });
  });

  it('when the copy is not right on the disk', async () => {
    const world = damagedWorld({ fault: (call) => faultOf(call, 'read', KEPT, 'read-failed') });

    expect(await start(world)).toMatchObject({
      cause: 'not-the-same',
      message: `${KEPT} is not right on the disk. Nothing is changed`,
    });
  });

  it('when the disk is full at the mark or at the list, in the words of each system, and a mark of an earlier loss stays', async () => {
    const old = { [MARK]: '{"at":"2026-12-01T00:00:00.000Z","kept":"old"}' };
    for (const words of ['ENOSPC: no space left on device, write', 'EDQUOT: disk quota exceeded'])
      for (const path of [MARK, ITEMS])
        for (const texts of [{}, old])
          expect(await refused({ texts, fault: (call) => faultOf(call, 'write', path, words) })).toEqual({
            step: 'items',
            cause: 'disk-full',
            message: `cannot write ${path}: ${FULL}`,
          });
  });

  it('when the disk has no room for the lock, and it gives each other answer of the lock as it is', async () => {
    expect(await answerWith('cannot make a.lock: ENOSPC: no space left on device')).toEqual({ step: 'items', cause: 'disk-full', message: `cannot begin: ${FULL}` });
    expect(await answerWith('another start works')).toEqual({ step: 'items', cause: 'failed', message: 'another start works' });
  });

  it('when the file is a link to another place', async () => {
    const world = damagedWorld();
    const plain = { ...world.deps.plain, read: async () => ({ ok: false, error: { kind: 'not-plain', message: 'a link' } }) as const };

    expect(await start({ ...world, deps: { ...world.deps, plain } })).toMatchObject({ cause: 'not-plain', message: `cannot read ${ITEMS}: a link. Nothing is changed` });
  });
});

// Gives the world after a stop at this call, and how many calls there were.
const killedAt = async (kill: number): Promise<{ readonly world: RestoreWorld; readonly calls: number }> => {
  let calls = 0;
  const world = damagedWorld({
    fault: () => {
      calls += 1;
      if (calls === kill) throw new Error('killed');
    },
  });
  await Promise.allSettled([start(world)]);
  return { world, calls };
};

describe('a program that is killed at any call of the disk', () => {
  it('leaves the damaged file, or the new list with its copy and its mark, and the next start ends the work', async () => {
    const { calls } = await killedAt(0);
    const states = new Set<string>();
    for (let kill = 1; kill <= calls; kill += 1) {
      const { world } = await killedAt(kill);
      const state = [world.disk.text(ITEMS) === CUT, world.disk.text(KEPT) === CUT, world.disk.text(MARK) === MARK_TEXT].join(' ');
      states.add(state);

      expect([CUT, RESCUED]).toContain(world.disk.text(ITEMS) ?? '');
      expect(state).not.toMatch(/^false .*false/);
      expect(await start(world)).toMatchObject({ applied: true, readable: { all: 2, open: 1 } });
      expect([world.disk.text(ITEMS), world.disk.text(MARK) === undefined]).toEqual([RESCUED, false]);
    }

    expect(calls).toBeGreaterThan(5);
    expect([...states].toSorted((one, other) => one.localeCompare(other))).toEqual(['true false false', 'true true false', 'true true true']);
  });
});
