import { describe, expect, it } from 'bun:test';
import type { Release } from '../domain/release-name.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { stateOf } from '../domain/update-state.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { Alone } from './alone.ts';
import type { ReleaseFeedError } from './ports/release-feed.ts';
import type { UpdateDeps, UpdateNotice } from './update-notice.ts';
import { createUpdateNotice } from './update-notice.ts';

const FILE = 'user/ask-marcel/update.json';
const PAGE = 'https://github.com/ask-marcel/ask-marcel/releases';
const [TEST_2, TEST_3] = ['test-2' as Release, 'test-3' as Release];
const WINDOWS = { platform: 'win32', arch: 'x64' };

type World = {
  readonly notice: UpdateNotice;
  readonly asked: ReadonlyArray<string>;
  readonly kept: () => unknown;
  // The file on GitHub, the day of the computer, and what an owner does while GitHub answers.
  readonly set: { news: Result<string, ReleaseFeedError>; now: Date; meanwhile: () => Promise<unknown> };
};

const newsOf = (version: string): Result<string, ReleaseFeedError> => ok(`{"format":1,"version":"${version}"}`);

// One piece of work at a time, as the real lock does it.
const oneAtATime = (): Alone => {
  const line = { end: Promise.resolve<unknown>(undefined) };
  return async (work) => {
    const before = line.end;
    const { promise, resolve } = Promise.withResolvers<unknown>();
    line.end = promise;
    await before;
    const done = await work();
    resolve(undefined);
    return done;
  };
};

// A user with test-2 on 27 December, and test-3 on GitHub.
const world = (more: Partial<UpdateDeps> = {}, seed: FilesFakeSeed = {}): World => {
  const files = createFilesFake(seed);
  const asked: string[] = [];
  const set: World['set'] = { news: newsOf('test-3'), now: new Date(2026, 11, 27, 9), meanwhile: async () => {} };
  const read = async (): Promise<Result<string, ReleaseFeedError>> => {
    asked.push(set.now.toDateString());
    await set.meanwhile();
    return set.news;
  };
  const deps = { files, clock: { now: () => set.now }, alone: oneAtATime(), feed: { read } };
  const notice = createUpdateNotice({ ...deps, stateFile: FILE, installed: TEST_2, computer: WINDOWS, mayAsk: true, ...more });
  return { notice, asked, set, kept: () => (files.written[FILE] === undefined ? undefined : stateOf(files.written[FILE])) };
};

describe('hearing about a new version', () => {
  it('the first use only starts a check, the next use gives the news, and an answer brings seven quiet days', async () => {
    const { notice, set } = world();

    expect(await notice.look()).toEqual({ notice: null, isDue: true });
    await notice.check();
    // A scheduled run looks too, as often as it wants: only `tell` starts the quiet days.
    expect(await notice.look()).toEqual({ notice: TEST_3, isDue: false });
    expect(await notice.look()).toEqual({ notice: TEST_3, isDue: false });
    expect(await notice.tell()).toEqual({
      ok: true,
      value: {
        installed: TEST_2,
        newest: TEST_3,
        isNewer: true,
        page: `${PAGE}/tag/test-3`,
        zip: 'ask-marcel-win-x64.zip',
        steps: [`Open ${PAGE}/tag/test-3`, expect.stringContaining('ask-marcel-win-x64.zip'), expect.stringContaining('Install this skill.')],
        checks: 'on',
        checkedOn: '2026-12-27',
      },
    });
    expect(await notice.look()).toEqual({ notice: null, isDue: false });
    set.now = new Date(2027, 0, 2, 9);
    expect(await notice.look()).toEqual({ notice: null, isDue: true });
    set.now = new Date(2027, 0, 3, 9);
    expect(await notice.look()).toEqual({ notice: TEST_3, isDue: true });
  });

  it('after the install of the new version, the notice is gone', async () => {
    const { notice, kept } = world();
    await notice.check();
    const installed = world({ installed: TEST_3 }, { texts: { [FILE]: JSON.stringify(kept()) } });

    expect(await installed.notice.look()).toEqual({ notice: null, isDue: false });
    expect(await installed.notice.tell()).toMatchObject({ value: { isNewer: false, newest: TEST_3, page: PAGE, steps: [], checkedOn: '2026-12-27' } });
  });

  it('"not this version" is quiet until a newer one comes', async () => {
    const { notice, set } = world();
    await notice.check();

    expect(await notice.skip(TEST_3)).toMatchObject({ ok: true, value: { isNewer: true } });
    expect(await notice.look()).toEqual({ notice: null, isDue: false });
    set.now = new Date(2026, 11, 28, 9);
    set.news = newsOf('0.1.0');
    await notice.check();
    expect(await notice.look()).toEqual({ notice: '0.1.0' as Release, isDue: false });
  });
});

describe('asking GitHub', () => {
  it('one time a day, also after a failure, an answer of another form, or two starts', async () => {
    const failures = [err({ kind: 'not-reached', message: 'offline' } as const), ok('<html>Sign in to the network</html>'), ok('')];
    for (const news of failures) {
      const { notice, asked, set } = world();
      set.news = news;
      await Promise.all([notice.check(), notice.check()]);
      await notice.check();

      expect(await notice.tell()).toMatchObject({ ok: true, value: { newest: null, isNewer: false, checkedOn: null } });
      expect(asked).toHaveLength(1);
      set.now = new Date(2026, 11, 28, 0, 1);
      await notice.check();
      expect(asked).toHaveLength(2);
    }
  });

  it('a failure keeps the version that is known', async () => {
    const { notice, set } = world();
    await notice.check();
    set.now = new Date(2026, 11, 28, 9);
    set.news = err({ kind: 'refused', message: 'status 429' });
    await notice.check();

    expect(await notice.look()).toEqual({ notice: TEST_3, isDue: false });
    // The owner hears the day of the last answer, not the day on which nobody could look.
    expect(await notice.tell()).toMatchObject({ value: { newest: TEST_3, checkedOn: '2026-12-27' } });
    set.now = new Date(2026, 11, 29, 9);
    set.news = newsOf('test-3');
    expect(await notice.tell()).toMatchObject({ value: { checkedOn: '2026-12-29' } });
  });

  it('a version that we take back is not told any more', async () => {
    const { notice, set } = world();
    await notice.check();
    set.now = new Date(2026, 11, 28, 9);
    set.news = newsOf('test-2');
    await notice.check();

    expect(await notice.look()).toEqual({ notice: null, isDue: false });
  });

  it('after "stop", never by itself, and "on" brings it back', async () => {
    const { notice, asked, set } = world();
    expect(await notice.turn('off')).toMatchObject({ ok: true, value: { checks: 'off' } });
    await notice.check();
    expect(await notice.look()).toEqual({ notice: null, isDue: false });
    expect(asked).toEqual([]);

    // The owner asks "is there a new version?".
    expect(await notice.tell()).toMatchObject({ value: { newest: TEST_3, isNewer: true, checks: 'off' } });
    expect(asked).toHaveLength(1);
    set.now = new Date(2027, 0, 20, 9);
    expect(await notice.look()).toEqual({ notice: null, isDue: false });
    expect(await notice.turn('on')).toMatchObject({ value: { checks: 'on' } });
    expect(await notice.look()).toEqual({ notice: TEST_3, isDue: true });
  });

  it('a "stop" that comes while GitHub answers is not lost', async () => {
    const { notice, set, kept } = world();
    set.meanwhile = async () => notice.turn('off');
    await notice.check();

    expect(kept()).toMatchObject({ checks: 'off', newest: TEST_3 });
  });

  it('never where nothing may ask, also when the owner asks', async () => {
    const { notice, asked } = world({ mayAsk: false }, { texts: { [FILE]: '{"checks":"on","newest":"test-3"}' } });
    await notice.check();

    expect(await notice.look()).toEqual({ notice: null, isDue: false });
    expect(await notice.tell()).toMatchObject({ ok: true, value: { newest: TEST_3, isNewer: true, checks: 'off', checkedOn: null } });
    expect(asked).toEqual([]);
  });
});

describe('a disk that does not take the file', () => {
  it('with a file that cannot be written, nobody is asked, and a "stop" says that it is not kept', async () => {
    const { notice, asked } = world({}, { failWriteAt: [FILE] });
    const refused = { ok: false, error: { step: 'update', cause: 'state', message: `cannot write ${FILE}: cannot write ${FILE}` } };

    expect(await notice.check()).toEqual(refused as never);
    expect(await notice.tell()).toEqual(refused as never);
    expect(await notice.turn('off')).toEqual(refused as never);
    expect(asked).toEqual([]);
  });

  it('a file that cannot be read can hold a "stop", so nobody is asked and it is not written over', async () => {
    const { notice, asked, kept } = world({}, { failReadAt: [FILE] });

    expect(await notice.look()).toEqual({ notice: null, isDue: false });
    expect(await notice.check()).toEqual({ ok: false, error: { step: 'update', cause: 'state', message: `cannot read ${FILE}: cannot read ${FILE}` } });
    expect(await notice.skip(TEST_3)).toMatchObject({ ok: false });
    expect([asked, kept()]).toEqual([[], undefined]);
  });

  it('when another start holds the lock, the check ends with nothing done', async () => {
    const busy = err({ step: 'update', cause: 'busy', message: 'another start' });
    const { notice, asked } = world({ alone: async () => busy });

    expect(await notice.check()).toEqual(busy);
    expect(asked).toEqual([]);
  });
});
