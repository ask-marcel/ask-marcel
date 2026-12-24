import { describe, expect, it } from 'bun:test';
import { err } from '../domain/result.ts';
import type { StoreSync } from '../domain/store-sync.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { chosenText, CHOSEN, deps, diskOf, first, HOME, NOW, STORE, TOOLS } from '../test-helpers/first-copy-world.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createToolsFake } from '../test-helpers/tools-fake.ts';
import { createCheckWorkspace } from './check-workspace.ts';
import { createItems } from './items.ts';
import type { Store } from './ports/store.ts';

const copyFrom = async (sync: StoreSync | undefined): Promise<string | undefined> => {
  const files = diskOf({ folders: ['Mailbox'], ...(sync !== undefined && { sync }) });
  const folders = { memoryFolder: `${HOME}/memory`, storeFolder: STORE, pluginsFolder: `${HOME}/plugins`, oldHome: 'work/.auto-chef' };
  const check = createCheckWorkspace({ ...deps(files, createProcessesFake()), ...folders, tools: createToolsFake(TOOLS) });
  const read = await check({ plugins: [], invalid: [], research: [], rules: [], noProof: [] });
  if (!read.ok) throw new Error('no check');
  return read.value.copyFrom;
};

describe('the days that the copy holds', () => {
  const end = { endedAt: NOW, ok: true, exitCode: 0, lastLine: '' };
  const done: StoreSync = { ...first, startedAt: '2026-11-29T08:00:00.000Z', end };
  const failed = { ...end, ok: false, exitCode: 1 };
  const extended = (firstDay: string | null): StoreSync => ({ ...done, earlier: { firstDay, sources: ['Mailbox'] } });

  it('check gives the first day: the one of the set-up, also when a part of the first copy is missing', async () => {
    expect(await copyFrom(done)).toBe('2026-11-26');
    expect(await copyFrom({ ...done, end: failed })).toBe('2026-11-26');
    expect(await copyFrom({ ...done, window: { since: '2026-10-01' } })).toBe('2026-10-01');
    expect(await copyFrom({ ...done, window: { since: 'all' } })).toBe('all');
  });

  it('a later set-up takes no day away, and its older days count only when it ended well', async () => {
    const older: StoreSync = { ...extended('2026-11-20'), window: { since: '2026-10-01' } };

    expect(await copyFrom(older)).toBe('2026-10-01');
    expect(await copyFrom({ ...older, end: failed })).toBe('2026-11-20');
    expect(await copyFrom({ ...older, end: null })).toBe('2026-11-20');
    expect(await copyFrom(extended('2026-11-20'))).toBe('2026-11-20');
    expect(await copyFrom(extended(null))).toBe('2026-11-26');
  });

  it('it says nothing when it does not know the day', async () => {
    expect(await copyFrom({ ...extended(null), end: failed })).toBeUndefined();
    expect(await copyFrom(undefined)).toBeUndefined();
  });
});

const [BOOK, INPUT] = [`${HOME}/items.json`, `${HOME}/input.json`];
const item = { id: 1, kind: 'action', state: 'open', title: 'Offer', due: null, who: null, keys: {}, links: {}, since: NOW, updated: NOW, closed: null, why: null };
const readMessageIndex: Store['readMessageIndex'] = async (path) => err({ kind: 'read-failed', path, message: 'the disk is broken' });
const messageOf = async (chosen: string, store = createStoreFake()): Promise<string | undefined> => {
  const files: FilesFake = createFilesFake({
    texts: {
      [BOOK]: JSON.stringify({ nextId: 2, items: [item] }),
      [INPUT]: JSON.stringify({ operations: [{ op: 'close', id: 1, state: 'done', by: 'mail' }] }),
      [CHOSEN]: chosen,
    },
  });
  const items = createItems({ files, store, clock: createClockFake(NOW, 0), logger: createLoggerFake(), home: HOME, storeFolder: STORE });
  const applied = await items.apply(INPUT);
  return applied.ok ? undefined : applied.error.message;
};

describe('a close by mail while the mail is not in the copy', () => {
  it('it is refused with what the agent can do, and with no such reason it names the file', async () => {
    const words = 'cannot prove a reply by mail: the mail is not in the copy yet. Leave the item open, or close it by chat or other';

    const awaited = chosenText({ sources: [{ kind: 'mailbox', name: 'Mailbox' }] });

    expect(await messageOf(awaited)).toBe(words);
    expect(await messageOf(awaited, { ...createStoreFake(), readMessageIndex })).toContain('the disk is broken');
    expect(await messageOf(chosenText({}))).toContain('no such path');
  });
});
