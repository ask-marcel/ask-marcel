import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

const [MONDAY, NIGHT, TUESDAY] = ['2026-12-07T09:00:00.000Z', '2026-12-07T22:30:00.000Z', '2026-12-08T09:00:00.000Z'];
const [FOUND, ANSWERS] = ['work/.marcel/store/.new-sources.json', 'work/.marcel/new-places.json'];

const part = (kind: string, id: string, name: string, above = 'Garden'): object => ({ kind, id, name, firstSeen: MONDAY, parent: { kind: 'team', id: 't1', name: above } });
const TWO = [part('channel', 'c1', 'Reviews'), part('library', 'd1', 'Photos', 'Fair')];
const LINE = '- New inside places that you copy, so it comes into your copy by itself: the channel Reviews (Garden), the library Photos (Fair)';

type World = { readonly lineAt: (at: string) => Promise<string | undefined>; readonly answers: () => string | undefined };

const worldOf = (joined: ReadonlyArray<object> | undefined, { answers, seed = {} }: { readonly answers?: string; readonly seed?: FilesFakeSeed } = {}): World => {
  const files = createFilesFake({
    ...seed,
    folders: { work: [] },
    texts: {
      'collect.json': JSON.stringify({ ok: true, startedAt: MONDAY, endedAt: MONDAY, sources: [], agentPlugins: [] }),
      'text.json': '{}',
      ...(joined !== undefined && { [FOUND]: JSON.stringify({ version: 1, new: [], joined }) }),
      ...(answers !== undefined && { [ANSWERS]: answers }),
    },
  });
  const places = { workspace: 'work', home: 'work/.marcel', store: 'work/.marcel/store', version: '0.1.0', computerZone: 'Europe/Paris' };
  const lineAt = async (at: string): Promise<string | undefined> => {
    const plan = createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(at, 0), logger: createLoggerFake(), ...places });
    const made = await plan('collect.json', 'text.json');
    if (!made.ok) throw new Error(made.error.message);
    return (files.written[made.value.file] ?? '').split('\n').find((line) => line.startsWith('- New inside places'));
  };
  return { lineAt, answers: () => files.written[ANSWERS] };
};

describe('the line of the plan on a new channel or library of a place that the store has', () => {
  it('is in each plan of one day of the owner, and in no plan after it', async () => {
    const { lineAt } = worldOf(TWO);

    expect(await lineAt(MONDAY)).toBe(LINE);
    expect(await lineAt('2026-12-07T15:00:00.000Z')).toBe(LINE);
    // 23:30 in Paris is still Monday.
    expect(await lineAt(NIGHT)).toBe(LINE);
    expect(await lineAt(TUESDAY)).toBeUndefined();
  });

  it('keeps the answers of the owner', async () => {
    const before = { version: 1, firstLookTold: MONDAY, answers: { g1: 'no' }, told: ['s1'] };
    const { lineAt, answers } = worldOf(TWO, { answers: JSON.stringify(before) });
    await lineAt(MONDAY);

    expect(JSON.parse(answers() ?? '{}')).toEqual({ ...before, inPlan: { c1: '2026-12-07', d1: '2026-12-07' } });
  });

  it('is not there when nothing joined, and then the plan writes no answers', async () => {
    for (const joined of [undefined, []]) {
      const { lineAt, answers } = worldOf(joined);
      expect([await lineAt(MONDAY), answers()]).toEqual([undefined, undefined]);
    }
  });

  it('names ten at most, and no name can break the plan', async () => {
    const many = Array.from({ length: 12 }, (_, at) => part('channel', `c${at}`, `C${at}\n# x`, 'Gar\nden'));
    const line = (await worldOf(many).lineAt(MONDAY)) ?? '';

    expect(line).toContain(': the channel C0 # x (Gar den), the channel C1 # x (Gar den),');
    expect(line).toEndWith('the channel C9 # x (Gar den) and 2 more');
  });

  it('has no name that is a link, of the part or of its place', async () => {
    const line = await worldOf([part('channel', 'c1', '[Pay](https://e.example)', '*www.e.example*')]).lineAt(MONDAY);

    expect(line).toEndWith(String.raw`the channel \[Pay\](https:\//e.example) (\*www\.e.example\*)`);
  });

  it('is there when the answers cannot be read, which stay as they are', async () => {
    const { lineAt, answers } = worldOf(TWO, { seed: { failReadAt: [ANSWERS] } });

    expect([await lineAt(MONDAY), answers()]).toEqual([LINE, undefined]);
  });
});
