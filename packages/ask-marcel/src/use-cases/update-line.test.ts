import { describe, expect, it } from 'bun:test';
import type { Release } from '../domain/release-name.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { stateOf } from '../domain/update-state.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { ReleaseFeedError } from './ports/release-feed.ts';
import type { UpdateDeps, UpdateNotice } from './update-notice.ts';
import { createUpdateNotice } from './update-notice.ts';

// The last message of a scheduled run. Nobody is there, so it is one line or nothing, and never an error.
const FILE = 'user/ask-marcel/update.json';
const NEWS = { line: 'A new version of Ask Marcel is ready: 1.2.0. You have 1.0.0. Say "update Ask Marcel" if you want it.' };
const NOTHING = { line: null };
const ON_GITHUB: Result<string, ReleaseFeedError> = ok('{"format":1,"version":"1.2.0"}');

type World = {
  readonly notice: UpdateNotice;
  readonly asked: () => number;
  readonly kept: () => unknown;
  readonly set: { news: Result<string, ReleaseFeedError>; now: Date; isCut: boolean };
};
const newWorld = (more: Partial<UpdateDeps> = {}, seed: FilesFakeSeed = {}): World => {
  const files = createFilesFake(seed);
  const set: World['set'] = { news: ON_GITHUB, now: new Date(2026, 11, 30, 7), isCut: false };
  const count = { asked: 0 };
  const feed: UpdateDeps['feed'] = {
    read: async () => {
      count.asked += 1;
      if (set.isCut) throw new Error('the app ended the program');
      return set.news;
    },
  };
  const deps: UpdateDeps = {
    files,
    clock: { now: () => set.now },
    alone: async (work) => work(),
    feed,
    stateFile: FILE,
    installed: '1.0.0' as Release,
    computer: { platform: 'linux', arch: 'x64' },
    mayAsk: true,
  };
  return { notice: createUpdateNotice({ ...deps, ...more }), asked: () => count.asked, set, kept: () => stateOf(files.written[FILE] ?? '') };
};

// The app ends the check in the background right after its note of the day: no answer of GitHub is kept.
const cut = async ({ notice, set, kept }: World, day: number): Promise<void> => {
  set.now = new Date(2026, 11, day, 7);
  set.isCut = true;
  await expect(notice.check()).rejects.toThrow('the app ended the program');
  set.isCut = false;
  expect(kept()).toMatchObject({ triedOn: `2026-12-${String(day)}` });
};

describe('the line of a scheduled run', () => {
  it('comes in the first run already, one time a day, until the owner heard the question', async () => {
    const { notice, set, asked } = newWorld();
    expect(await notice.line()).toEqual(NEWS);
    set.now = new Date(2026, 11, 30, 23, 59);
    expect(await notice.line()).toEqual(NOTHING);
    expect(asked()).toBe(1);

    set.now = new Date(2026, 11, 31, 0, 1);
    expect(await notice.line()).toEqual(NEWS);
    expect(asked()).toBe(2);
  });

  it('starts no quiet days: the run with the owner still asks, and then the line is quiet for seven days', async () => {
    const { notice, set, kept } = newWorld();
    await notice.line();
    expect(kept()).toMatchObject({ told: null, quietUntil: null, named: '1.2.0', namedOn: '2026-12-30' });
    expect(await notice.look()).toEqual({ notice: '1.2.0' as Release, isDue: false });

    await notice.tell();
    set.now = new Date(2027, 0, 5, 7);
    expect(await notice.line()).toEqual(NOTHING);
    set.now = new Date(2027, 0, 6, 7);
    expect(await notice.line()).toEqual(NEWS);
  });

  it('names a second version that comes on the same day', async () => {
    const state = { checks: 'on', triedOn: '2026-12-30', newest: '1.2.0', named: '1.1.0', namedOn: '2026-12-30' };
    const { notice } = newWorld({}, { texts: { [FILE]: JSON.stringify(state) } });
    expect(await notice.line()).toEqual(NEWS);
    expect(await notice.line()).toEqual(NOTHING);
  });

  it('is quiet after "not this version", after "stop", with no newer version, and where nothing may ask', async () => {
    const [skipped, stopped, same] = [newWorld(), newWorld(), newWorld({ installed: '1.2.0' as Release })];
    await skipped.notice.skip('1.2.0' as Release);
    await stopped.notice.turn('off');
    const forbidden = newWorld({ mayAsk: false }, { texts: { [FILE]: '{"checks":"on","newest":"1.2.0"}' } });

    for (const { notice } of [skipped, stopped, same, forbidden]) expect(await notice.line()).toEqual(NOTHING);
    expect([stopped.asked(), forbidden.asked()]).toEqual([0, 0]);
  });
});

describe('the app ends the check in the background right after its note of the day', () => {
  it('the line asks by itself, and comes on two days one after the other', async () => {
    const world = newWorld();
    for (const [day, requests] of [
      [30, 2],
      [31, 4],
    ] as const) {
      await cut(world, day);
      expect(await world.notice.line()).toEqual(NEWS);
      expect(await world.notice.line()).toEqual(NOTHING);
      expect(world.asked()).toBe(requests);
    }
  });

  it('with GitHub away, two lines on one day ask one time, and the next day asks again', async () => {
    const world = newWorld();
    await cut(world, 30);
    world.set.news = err({ kind: 'not-reached', message: 'offline' });
    expect(await world.notice.line()).toEqual(NOTHING);
    world.set.news = ON_GITHUB;
    expect(await world.notice.line()).toEqual(NOTHING);
    expect(world.asked()).toBe(2);

    await cut(world, 31);
    expect(await world.notice.line()).toEqual(NEWS);
  });

  it('after an answer of today, the line does not ask, and after a line no check is due', async () => {
    const [checked, lined] = [newWorld(), newWorld()];
    await checked.notice.check();
    expect(await checked.notice.line()).toEqual(NEWS);

    lined.set.news = err({ kind: 'not-reached', message: 'offline' });
    await lined.notice.line();
    await lined.notice.check();
    expect(await lined.notice.look()).toEqual({ notice: null, isDue: false });
    expect([checked.asked(), lined.asked()]).toEqual([1, 1]);
  });

  it('an owner who asks two times with GitHub away causes one request, and a line with no news notes no version', async () => {
    const [owner, scheduled] = [newWorld(), newWorld()];
    for (const { set } of [owner, scheduled]) set.news = err({ kind: 'not-reached', message: 'offline' });
    await owner.notice.tell();
    await owner.notice.tell();
    expect(owner.asked()).toBe(1);

    await scheduled.notice.line();
    expect(scheduled.kept()).toMatchObject({ runTriedOn: '2026-12-30', named: null, namedOn: null });
  });

  it('after "stop" the line never asks', async () => {
    const world = newWorld({}, { texts: { [FILE]: '{"checks":"off","triedOn":"2026-12-30"}' } });
    expect(await world.notice.line()).toEqual(NOTHING);
    expect(world.asked()).toBe(0);
  });
});

describe('what fails gives no line and no error', () => {
  it('GitHub does not answer, or answers with another text: nothing, and the next day works', async () => {
    for (const news of [
      err({ kind: 'not-reached', message: 'offline' } as const),
      err({ kind: 'refused', message: 'status 404' } as const),
      ok('<html>Sign in to the network</html>'),
    ]) {
      const { notice, set } = newWorld();
      set.news = news;
      expect(await notice.line()).toEqual(NOTHING);
      set.now = new Date(2026, 11, 31, 7);
      set.news = ON_GITHUB;
      expect(await notice.line()).toEqual(NEWS);
    }
  });

  it('a version that is known already is named, also when GitHub does not answer today', async () => {
    const { notice, set } = newWorld();
    await notice.check();
    set.now = new Date(2026, 11, 31, 7);
    set.news = err({ kind: 'not-reached', message: 'offline' });
    expect(await notice.line()).toEqual(NEWS);
  });

  it('the file cannot be read or written, or another start has it: nothing', async () => {
    const known = { texts: { [FILE]: '{"checks":"on","triedOn":"2026-12-30","newest":"1.2.0"}' } };
    const busy = err({ step: 'update', cause: 'busy', message: 'another start' });
    const worlds = [newWorld({}, { ...known, failWriteAt: [FILE] }), newWorld({}, { ...known, failReadAt: [FILE] }), newWorld({ alone: async () => busy }, known)];

    for (const { notice } of worlds) expect(await notice.line()).toEqual(NOTHING);
    expect(await newWorld({}, known).notice.line()).toEqual(NEWS);
  });
});

const NO_QUESTION = { question: null };
const QUESTION = { question: { installed: '1.0.0', newest: '1.2.0', isNewer: true, checks: 'on' } };
const OFFLINE = err({ kind: 'not-reached', message: 'offline' } as const);

describe('the question of a run with the owner', () => {
  it('comes also after a check that was cut, on two days, and only the answer "later" starts the seven quiet days', async () => {
    const later = newWorld();
    for (const day of [30, 31]) {
      const world = newWorld();
      await cut(world, day);
      expect(await world.notice.ask()).toMatchObject(QUESTION);
      expect(world.asked()).toBe(2);
    }
    expect(await later.notice.ask()).toMatchObject(QUESTION);
    expect(later.kept()).toMatchObject({ told: null, quietUntil: null, named: null });
    expect(await later.notice.ask()).toMatchObject(QUESTION);
    expect(later.asked()).toBe(1);

    expect(await later.notice.later('1.2.0' as Release)).toMatchObject({ ok: true, value: { newest: '1.2.0' } });
    expect(later.kept()).toMatchObject({ told: '1.2.0', quietUntil: '2027-01-06' });
    later.set.now = new Date(2027, 0, 5, 7);
    expect(await later.notice.ask()).toEqual(NO_QUESTION);
    later.set.now = new Date(2027, 0, 6, 7);
    expect(await later.notice.ask()).toMatchObject(QUESTION);
  });

  it('comes on the day of the line too, with one look for both', async () => {
    const { notice, asked } = newWorld();
    expect(await notice.line()).toEqual(NEWS);
    expect(await notice.ask()).toMatchObject(QUESTION);
    expect(asked()).toBe(1);
  });

  it('with GitHub away says nothing, and line and question together look one time a day', async () => {
    const world = newWorld();
    await cut(world, 30);
    world.set.news = OFFLINE;
    expect(await world.notice.ask()).toEqual(NO_QUESTION);
    expect(await world.notice.line()).toEqual(NOTHING);
    expect(await world.notice.ask()).toEqual(NO_QUESTION);
    expect(world.asked()).toBe(2);
    expect(world.kept()).toMatchObject({ told: null, quietUntil: null });
  });

  it('stays away after "not this version" and "stop", with no newer version, where nothing may ask, and with no note', async () => {
    const [skipped, stopped, same] = [newWorld(), newWorld(), newWorld({ installed: '1.2.0' as Release })];
    await skipped.notice.skip('1.2.0' as Release);
    await stopped.notice.turn('off');
    const known = { texts: { [FILE]: '{"checks":"on","newest":"1.2.0"}' } };
    const forbidden = newWorld({ mayAsk: false }, known);
    const full = newWorld({}, { ...known, failWriteAt: [FILE] });

    for (const { notice } of [skipped, stopped, same, forbidden, full]) expect(await notice.ask()).toEqual(NO_QUESTION);
    expect([stopped.asked(), forbidden.asked()]).toEqual([0, 0]);
  });
});

describe('the owner asks if there is a newer version', () => {
  it('looks each time, also after a look of today, after "not this version" and after "stop"', async () => {
    const { notice, asked, set, kept } = newWorld({}, { texts: { [FILE]: '{"checks":"off","skipped":"1.2.0"}' } });
    set.news = ok('{"format":1,"version":"1.0.0"}');
    expect(await notice.now()).toMatchObject({ ok: true, value: { isNewer: false, newest: '1.0.0', looked: true, checks: 'off' } });
    set.news = ON_GITHUB;
    expect(await notice.now()).toMatchObject({ ok: true, value: { isNewer: true, newest: '1.2.0', looked: true, checkedOn: '2026-12-30' } });
    expect(asked()).toBe(2);
    expect(kept()).toMatchObject({ checks: 'off', told: '1.2.0', quietUntil: '2027-01-06', triedOn: '2026-12-30' });
  });

  it('with no answer it says so, also when an answer of today said that nothing is newer', async () => {
    const { notice, set } = newWorld({ installed: '1.2.0' as Release });
    await notice.check();
    for (const news of [OFFLINE, ok('<html>Sign in to the network</html>')]) {
      set.news = news;
      expect(await notice.now()).toMatchObject({ ok: true, value: { isNewer: false, looked: false, checkedOn: '2026-12-30' } });
    }
  });

  it('asks nobody where nothing may ask, and tells of a file that it cannot use', async () => {
    const forbidden = newWorld({ mayAsk: false });
    expect(await forbidden.notice.now()).toMatchObject({ ok: true, value: { looked: false, checks: 'off' } });
    expect(forbidden.asked()).toBe(0);
    expect(await newWorld({}, { failWriteAt: [FILE] }).notice.now()).toMatchObject({ ok: false, error: { cause: 'state' } });

    // The disk is full right after the note of the day, or right after the answer.
    for (const times of [1, 2]) expect(await newWorld({}, { failWriteAfter: { [FILE]: times } }).notice.now()).toMatchObject({ ok: false, error: { cause: 'state' } });
  });
});
