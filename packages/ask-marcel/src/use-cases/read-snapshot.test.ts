import { describe, expect, it } from 'bun:test';
import { openDraftsOf } from '../domain/open-drafts.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { readSnapshots } from './read-snapshot.ts';

const [MONDAY, TUESDAY, NOW] = ['2026-11-23T08-00-00Z', '2026-11-24T08-00-00Z', '2026-11-25T08-00-00Z'] as const;
const RUN_START = '2026-11-25T08:00:00.000Z';
const ROOT = 'work/.auto-chef/learn/snapshots';
const draft = (id: string, closedAt?: unknown): string => JSON.stringify({ id, internetMessageId: `<${id}@mail>`, subject: id, to: [], cc: [], text: 'Yes.', closedAt });

// Reads these files, by snapshot folder and file name.
const read = async (folders: Readonly<Record<string, Readonly<Record<string, string>>>>): ReturnType<typeof readSnapshots> => {
  const entries = { [ROOT]: Object.keys(folders).map((name) => ({ name, isFolder: true, modifiedAt: RUN_START })) };
  const texts = Object.entries(folders).flatMap(([stamp, files]) => Object.entries(files).map(([name, text]) => [`${ROOT}/${stamp}/${name}`, text] as const));
  const names = Object.fromEntries(Object.entries(folders).map(([stamp, files]) => [`${ROOT}/${stamp}`, Object.keys(files)]));
  return readSnapshots(createFilesFake({ entries, texts: Object.fromEntries(texts), folders: names }), 'work/.auto-chef', NOW);
};

describe('the snapshots of the earlier runs', () => {
  it('come newest first, and only a file with the name of a draft file is a draft', async () => {
    const files = { 'a1.json': draft('one'), 'copy of a1.json': draft('two'), 'a1.json.bak': draft('three'), 'moves.json': draft('four') };
    const snapshots = await read({ [MONDAY]: files, [TUESDAY]: {}, [NOW]: { 'b2.json': draft('five') } });

    expect(snapshots).toMatchObject({
      ok: true,
      value: [
        { stamp: TUESDAY, drafts: [] },
        { stamp: MONDAY, drafts: [{ shot: { id: 'one' }, closedAt: null }] },
      ],
    });
    expect(snapshots.ok && snapshots.value.map(({ drafts }) => drafts.length)).toEqual([0, 1]);
  });

  it('a snapshot with no meta file, and with no file at all, has an empty signature, no time and no move', async () => {
    const snapshots = await read({ [MONDAY]: {} });

    expect(snapshots).toEqual({ ok: true, value: [{ stamp: MONDAY, folder: `${ROOT}/${MONDAY}`, signature: '', takenAt: Number.NaN, drafts: [], moves: [] }] });
  });

  it('a draft is closed only by a time before this run: a value that is no text, or the start of this run itself, leaves it open', async () => {
    const files = { 'a1.json': draft('number', 5), 'a2.json': draft('this-run', RUN_START), 'a3.json': draft('before', '2026-11-25T07:59:59.999Z') };
    const snapshots = await read({ [MONDAY]: { ...files, 'meta.json': JSON.stringify({ takenAt: '2026-11-23T09:00:00.000Z' }) } });

    const open = snapshots.ok ? openDraftsOf(snapshots.value, Date.parse(RUN_START)) : [];
    expect(open.map(({ shot }) => shot.id)).toEqual(['number', 'this-run']);
  });
});
