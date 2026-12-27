import { describe, expect, it } from 'bun:test';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import type { CollectSummary } from './collect.ts';
import type { Done } from './done.ts';
import { createClosingDone, createOpeningCollect, isPlanMade } from './open-plan.ts';
import type { StepError } from './ports/step-error.ts';

// While a plan is made, a background update steps aside. It never keeps the owner out, and it ends by itself.

const [HOME, OTHER_HOME] = ['work/.marcel', 'other/.marcel'];
const OPEN = `${HOME}/open-plan.json`;
const [FIRST, SECOND] = ['2026-12-07T08:00:00.000Z', '2026-12-07T09:00:00.000Z'];

// The fake of the files, where a file that was removed is also gone.
const newDisk = (seed: Parameters<typeof createFilesFake>[0] = {}): FilesFake => {
  const fake = createFilesFake(seed);
  const gone = new Set<string>();
  return {
    ...fake,
    readText: async (path) => (gone.has(path) ? err({ kind: 'not-found', path, message: 'gone' }) : fake.readText(path)),
    writeText: async (path, text) => {
      gone.delete(path);
      return fake.writeText(path, text);
    },
    remove: async (path) => {
      gone.add(path);
      return fake.remove(path);
    },
  };
};

const at = (time: string): { readonly now: () => Date } => ({ now: () => new Date(time) });
const isMadeAt = async (files: FilesFake, time: string, home = HOME): Promise<boolean> => isPlanMade({ files, clock: at(time), home });

const summaryOf = (startedAt: string, isGood = true): Result<CollectSummary, StepError> =>
  ok({ ok: isGood, startedAt, endedAt: startedAt, storeBusy: false, sources: [], agentPlugins: [] });
const failure: Result<never, StepError> = err({ step: 'collect', cause: 'io', message: 'no' });

const collectAt = async (files: FilesFake, time: string, result = summaryOf(time)): Promise<Result<CollectSummary, StepError>> =>
  createOpeningCollect({ files, clock: at(time), home: HOME }, async () => result)([]);
// The close of the run whose collect started at `startedAt`.
const closeOf = async (files: FilesFake, startedAt: string, isGood = true): Promise<void> => {
  const collected = summaryOf(startedAt);
  await files.writeText('collect.json', collected.ok ? JSON.stringify(collected.value) : '');
  const closed = ok({ ok: true, moved: true }) as unknown as Awaited<ReturnType<Done>>;
  await createClosingDone({ files, home: HOME }, async () => (isGood ? closed : failure))('collect.json');
};

describe('a plan that is being made', () => {
  it('is open from the start of its collect to its close', async () => {
    const files = newDisk();
    const during: boolean[] = [];
    const collect = createOpeningCollect({ files, clock: at(FIRST), home: HOME }, async () => {
      during.push(await isMadeAt(files, FIRST));
      return summaryOf(FIRST);
    });

    expect(await isMadeAt(files, FIRST)).toBe(false);
    expect(await collect([])).toEqual(summaryOf(FIRST));
    expect(during).toEqual([true]);
    expect(await isMadeAt(files, FIRST)).toBe(true);
    await closeOf(files, FIRST);
    expect(await isMadeAt(files, FIRST)).toBe(false);
  });

  it('that was left open, or whose app was killed, holds the background back for two hours', async () => {
    const files = newDisk();
    await collectAt(files, FIRST);

    expect(await isMadeAt(files, '2026-12-07T09:59:59.999Z')).toBe(true);
    expect(await isMadeAt(files, '2026-12-07T10:00:00.000Z')).toBe(false);
  });

  it('counts its two hours from the end of its collect', async () => {
    const files = newDisk();
    const times = [FIRST, SECOND];
    const clock = { now: () => new Date(times.shift() ?? SECOND) };
    await createOpeningCollect({ files, clock, home: HOME }, async () => summaryOf(FIRST))([]);

    expect(await isMadeAt(files, '2026-12-07T10:59:00.000Z')).toBe(true);
  });

  it('is not open for a clock that was set back since', async () => {
    const files = newDisk();
    await collectAt(files, SECOND);

    expect(await isMadeAt(files, FIRST)).toBe(false);
  });

  it('gives the background free when its collect did not update the store', async () => {
    const files = newDisk();

    expect(await collectAt(files, FIRST, summaryOf(FIRST, false))).toEqual(summaryOf(FIRST, false));
    expect(await isMadeAt(files, FIRST)).toBe(false);
    expect(await collectAt(files, FIRST, failure)).toEqual(failure);
    expect(await isMadeAt(files, FIRST)).toBe(false);
  });

  it('keeps no other plan out: the owner starts again, and the late close of the first run does not end the second plan', async () => {
    const files = newDisk();
    await collectAt(files, FIRST);
    expect(await collectAt(files, SECOND)).toEqual(summaryOf(SECOND));

    await closeOf(files, FIRST);
    expect(await isMadeAt(files, SECOND)).toBe(true);
    await closeOf(files, SECOND);
    expect(await isMadeAt(files, SECOND)).toBe(false);
  });

  it('stays open when the collect of another app fails or is busy', async () => {
    const files = newDisk();
    await collectAt(files, FIRST);
    await collectAt(files, SECOND, summaryOf(SECOND, false));

    expect(files.written[OPEN]).toBe(`{"at":"${FIRST}","startedAt":"${FIRST}"}\n`);
    expect(await isMadeAt(files, SECOND)).toBe(true);
    await closeOf(files, FIRST);
    expect(await isMadeAt(files, SECOND)).toBe(false);
  });

  it('is not put back when it was over: two hours old, or closed while the other collect ran', async () => {
    const [LATE, STATE] = ['2026-12-07T10:00:00.000Z', `${HOME}/state.json`];
    const old = newDisk();
    await collectAt(old, FIRST);
    await collectAt(old, LATE, failure);
    expect(old.removed).toEqual([OPEN]);

    // The state names the start of the closed collect to the second.
    const started = '2026-12-07T08:00:00.900Z';
    const stateOf = (stamp: string): string => JSON.stringify({ cursor: SECOND, snapshot: `state/messages-${stamp}.jsonl` });
    const [closed, before] = [newDisk({ texts: { [STATE]: stateOf('2026-12-07T08-00-00Z') } }), newDisk({ texts: { [STATE]: stateOf('2026-12-07T07-59-59Z') } })];
    for (const files of [closed, before]) {
      await collectAt(files, started);
      await collectAt(files, SECOND, failure);
    }
    expect(await isMadeAt(closed, SECOND)).toBe(false);
    expect(await isMadeAt(before, SECOND)).toBe(true);
  });

  it('of a run that is still collecting is put back too, and one that wrote its own entry meanwhile keeps it', async () => {
    const files = newDisk({ texts: { [OPEN]: `{"at":"${FIRST}","startedAt":null}\n` } });
    await collectAt(files, SECOND, failure);
    expect(files.written[OPEN]).toBe(`{"at":"${FIRST}","startedAt":null}\n`);

    const collect = createOpeningCollect({ files, clock: at(SECOND), home: HOME }, async () => {
      await collectAt(files, '2026-12-07T09:01:00.000Z');
      return failure;
    });
    await collect([]);
    expect(files.written[OPEN]).toContain('"startedAt":"2026-12-07T09:01:00.000Z"');
  });

  it('stays open when its close did not work', async () => {
    const files = newDisk();
    await collectAt(files, FIRST);
    await closeOf(files, FIRST, false);

    expect(await isMadeAt(files, FIRST)).toBe(true);
  });

  it('is of one work folder: a second one does not see it', async () => {
    const files = newDisk();
    await collectAt(files, FIRST);

    expect(await isMadeAt(files, FIRST, OTHER_HOME)).toBe(false);
  });

  it('is not open with a file that nobody can read, and a close then changes nothing', async () => {
    for (const text of ['', '{', '{"at":"soon","startedAt":null}', '[]']) {
      const files = newDisk({ texts: { [OPEN]: text } });
      expect(await isMadeAt(files, FIRST)).toBe(false);
      await closeOf(files, FIRST);
      expect(files.removed).toEqual([]);
    }
  });

  it('is written as one line, with the collect that it belongs to', async () => {
    const files = newDisk();
    await collectAt(files, FIRST);

    expect(files.written[OPEN]).toBe(`{"at":"${FIRST}","startedAt":"${FIRST}"}\n`);
  });

  it('does not stop the collect when its file cannot be written', async () => {
    const files = newDisk({ failWriteAt: [OPEN] });

    expect(await collectAt(files, FIRST)).toEqual(summaryOf(FIRST));
  });
});
