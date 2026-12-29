import { describe, expect, it } from 'bun:test';
import { readBackup } from '../domain/backup-file.ts';
import type { BackupWorld } from '../test-helpers/backup-world.ts';
import { backupWorld, HOME } from '../test-helpers/backup-world.ts';
import type { PlainDiskSeed } from '../test-helpers/plain-disk.ts';
import { APART, inHome, peopleKept, RECORD, recordTexts, TABLE, WORDS_RECORD } from '../test-helpers/record-world.ts';
import { JANE, ROBIN } from '../test-helpers/table-world.ts';
import { createBackup } from './backup.ts';

// What the program remembers of a memory table goes into a backup with the table of the same moment, or not at all.
const RECORDS = new Set(['glossary-state.json', 'people-apart.json', 'people-state.json']);
type Made = { readonly leftOut: unknown; readonly texts: Readonly<Record<string, string>> };
const make = async ({ disk, deps }: BackupWorld): Promise<Made> => {
  const made = await createBackup(deps)({ cloudOk: false });
  if (!made.ok || !made.value.made) throw new Error('no backup');
  const read = readBackup(disk.bytes.get(made.value.file) ?? new Uint8Array());
  if (!read.ok) throw new Error(read.error);
  return { leftOut: made.value.leftOut, texts: Object.fromEntries(read.value.files.map(({ path, data }) => [path, new TextDecoder().decode(data)])) };
};
const recordsIn = ({ texts }: Made): ReadonlyArray<string> => Object.keys(texts).filter((path) => RECORDS.has(path));
const worldWith = async (change: Readonly<Record<string, string>> = {}, fault?: PlainDiskSeed['fault']): Promise<BackupWorld> =>
  backupWorld({ texts: { ...inHome(await recordTexts()), ...change }, ...(fault !== undefined && { fault }) });

describe('a backup of the memory tables', () => {
  it('has the record of each table, and the word of the owner on two persons', async () => {
    const made = await make(await worldWith());

    expect(made).toMatchObject({ leftOut: [], texts: await recordTexts() });
  });

  it('has a record that the program was writing when it stopped', async () => {
    const { record } = await peopleKept(ROBIN, JANE);
    const half = `${JSON.stringify({ ...(JSON.parse(record) as object), next: (JSON.parse(record) as { readonly book: unknown }).book })}\n`;

    expect(await make(await worldWith({ [RECORD]: half }))).toMatchObject({ leftOut: [], texts: { 'people-state.json': half } });
  });

  it('names a record with a key, a damaged one, and one whose table stays out, and takes none of them', async () => {
    const { record } = await peopleKept({ ...JANE, About: 'password: Sunflower7!' });
    const withKey = await make(await worldWith({ [RECORD]: record, [WORDS_RECORD]: '{"version":1', [APART]: '{}' }));

    expect(withKey.leftOut).toEqual([
      { path: 'glossary-state.json', why: 'damaged' },
      { path: 'people-apart.json', why: 'damaged' },
      { path: 'people-state.json', why: 'key', line: 14 },
    ]);
    expect(recordsIn(withKey)).toEqual([]);
    expect(Object.keys(withKey.texts)).toContain('memory/people.md');

    const noTable = await make(await worldWith({ [TABLE]: 'password: Sunflower7!\n' }));
    expect(noTable.leftOut).toEqual([
      { path: 'memory/people.md', why: 'key', line: 1 },
      { path: 'people-state.json', why: 'no-table' },
    ]);
    expect(recordsIn(noTable)).toEqual(['glossary-state.json', 'people-apart.json']);
  });

  it('never follows a record that is a link', async () => {
    const world = backupWorld({ links: { [RECORD]: '/home/kim/.ask-marcel/token-cache.json' } });

    expect(await make(world)).toMatchObject({ leftOut: [{ path: 'people-state.json', why: 'link' }] });
  });
});

// Does `write` at each read of the table.
const during = async (write: (disk: Map<string, Uint8Array>, reads: number) => void): Promise<Made> => {
  let reads = 0;
  const world = await worldWith({}, ({ act, path }, disk) => {
    if (act !== 'read' || path !== TABLE) return;
    reads += 1;
    write(disk, reads);
  });
  return make(world);
};
const put = (disk: Map<string, Uint8Array>, path: string, text: string): void => {
  disk.set(path, new TextEncoder().encode(text));
};

describe('a backup while somebody writes', () => {
  it('takes the change that the owner saves in the table, with the record that sees it', async () => {
    const { table, record } = await peopleKept(ROBIN, JANE);
    const saved = table.replace('Buyer', 'Head of Buying');
    const made = await during((disk) => put(disk, TABLE, saved));

    expect(made).toMatchObject({ leftOut: [], texts: { 'memory/people.md': saved, 'people-state.json': record } });
  });

  it('looks again when the program wrote the record and the table in between', async () => {
    const next = await peopleKept(ROBIN, { ...JANE, Title: 'Director' });
    const made = await during((disk, reads) => {
      if (reads > 1) return;
      put(disk, RECORD, next.record);
      // The table of before is read, with the record of after.
      queueMicrotask(() => put(disk, TABLE, next.table));
    });

    expect(made).toMatchObject({ leftOut: [], texts: { 'memory/people.md': next.table, 'people-state.json': next.record } });
  });

  it('sees also a record that comes for the first time', async () => {
    const { record } = await peopleKept(ROBIN, JANE);

    let isFirst = true;
    const world = await worldWith({}, ({ act, path }, disk) => {
      if (!(act === 'read' && path === TABLE && isFirst)) {
        return;
      }

      isFirst = false;
      put(disk, RECORD, record);
    });
    world.disk.bytes.delete(RECORD);
    expect(await make(world)).toMatchObject({ leftOut: [], texts: { 'people-state.json': record } });
  });

  it('leaves out only the record that changes at each of three looks, and names it', async () => {
    const [one, other] = [await peopleKept(ROBIN), await peopleKept(JANE)];
    const seen: number[] = [];
    const made = await during((disk, reads) => {
      seen.push(reads);
      put(disk, RECORD, reads % 2 === 0 ? one.record : other.record);
    });

    expect(seen).toEqual([1, 2, 3]);
    expect(made.leftOut).toEqual([{ path: 'people-state.json', why: 'changed' }]);
    expect(recordsIn(made)).toEqual(['glossary-state.json', 'people-apart.json']);
    expect(Object.keys(made.texts)).toContain('memory/people.md');
  });

  it('stops when a record cannot be read', async () => {
    const world = await worldWith({}, ({ act, path }) => (act === 'read' && path === `${HOME}/people-state.json` ? 'read-failed' : undefined));

    expect(await createBackup(world.deps)({ cloudOk: false })).toMatchObject({ ok: false, error: { cause: 'read-failed' } });
  });
});
