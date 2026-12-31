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
  readonly set: { news: Result<string, ReleaseFeedError>; now: Date };
};
const newWorld = (more: Partial<UpdateDeps> = {}, seed: FilesFakeSeed = {}): World => {
  const files = createFilesFake(seed);
  const set: World['set'] = { news: ON_GITHUB, now: new Date(2026, 11, 30, 7) };
  const count = { asked: 0 };
  const feed: UpdateDeps['feed'] = {
    read: async () => {
      count.asked += 1;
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
