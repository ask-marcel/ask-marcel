import { describe, expect, it } from 'bun:test';
import { HOME } from '../test-helpers/backup-world.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { inHome, NO_JOIN, peopleKept, recordTexts } from '../test-helpers/record-world.ts';
import type { RestoreWorld } from '../test-helpers/restore-world.ts';
import { ARCHIVE, dataOn, IN_ZIP, restore, restoreWorld, zipOf } from '../test-helpers/restore-world.ts';
import { JANE, namesIn, PEOPLE, ROBIN } from '../test-helpers/table-world.ts';
import type { RowBook } from '../domain/row-book.ts';
import { fillRow } from '../domain/row-book.ts';
import { updateTable } from './kept-table.ts';

const KIM = { Name: 'Kim Lee', Addresses: 'kim@fabrikam.example', Title: 'Engineer', Sure: 'yes' };
// The present data: another person, and another word of the owner.
const present = async (): Promise<Readonly<Record<string, string>>> => {
  const { table, record } = await peopleKept(ROBIN, JANE, KIM);
  return inHome({ 'memory/people.md': table, 'people-state.json': record, 'people-apart.json': '{"version":1,"pairs":[]}\n', 'glossary-state.json': '{}' });
};
const worldOf = async (inZip: Readonly<Record<string, string>>): Promise<RestoreWorld> => restoreWorld({ texts: await present() }, {}, zipOf({ ...IN_ZIP, ...inZip }));
const promoted = (book: RowBook): RowBook => ({ ...book, rows: book.rows.map((row) => fillRow(row, { Title: 'Director' })) });
const update = async ({ disk }: RestoreWorld): Promise<RowBook> => {
  const done = await updateTable({ files: disk.files, home: HOME, spec: PEOPLE }, promoted);
  if (!done.ok) throw new Error(done.error.message);
  return done.value.book;
};

describe('a restore of the memory tables with their records', () => {
  it('puts each record back with its table, and the ones from before go to the archive', async () => {
    const texts = await recordTexts();
    const world = await worldOf(texts);
    const before = await present();

    expect(await restore(world, { apply: false })).toMatchObject({ rowsOfOwner: [] });
    expect(await restore(world)).toMatchObject({ applied: true, rowsOfOwner: [] });
    expect(dataOn(world.disk)).toMatchObject(texts);
    for (const name of ['people-state.json', 'people-apart.json', 'glossary-state.json']) expect(world.disk.text(`${ARCHIVE}/old/${name}`)).toBe(before[`${HOME}/${name}`]);
  });

  it('the program goes on with its own rows, and a person that the owner took out stays out', async () => {
    const { table, record } = await peopleKept(ROBIN, JANE);
    const withoutRobin = table
      .split('\n')
      .filter((line) => !line.includes('robin@'))
      .join('\n');
    const world = await worldOf({ 'memory/people.md': withoutRobin, 'people-state.json': record });
    await restore(world);
    const after = await update(world);

    expect(namesIn(after)).toEqual(['Jane Doe']);
    expect(after.gone).toEqual(['robin@northwind.example']);
    expect(after.rows[0]?.cells['Title']).toBe('Director');
  });

  it('a table with no record in the zip, or with a damaged one, is named, and gets no record of the present data', async () => {
    const { 'people-state.json': record = '', ...others } = await recordTexts();
    for (const zip of [others, { ...others, 'people-state.json': record.slice(0, 40) }]) {
      const world = await worldOf(zip);

      expect(await restore(world, { apply: false })).toMatchObject({ rowsOfOwner: ['memory/people.md'] });
      expect(await restore(world)).toMatchObject({ rowsOfOwner: ['memory/people.md'] });
      expect(world.disk.text(`${HOME}/people-state.json`)).toBeUndefined();
      expect(world.disk.text(`${HOME}/glossary-state.json`)).toBe(others['glossary-state.json']);
      const { rows } = await update(world);
      expect(rows.map(({ cells }) => cells['Title'])).toEqual(['Director', 'Buyer']);
    }
  });

  it('keeps the present word on two persons when the zip has none, or a damaged one', async () => {
    const zips: ReadonlyArray<Readonly<Record<string, string>>> = [{}, { 'people-apart.json': '{"version":2}' }];
    for (const zip of zips) {
      const world = await worldOf(zip);
      await restore(world);
      expect(world.disk.text(`${HOME}/people-apart.json`)).toBe('{"version":1,"pairs":[]}\n');
    }
    const world = await worldOf({ 'people-apart.json': NO_JOIN });
    await restore(world);
    expect(world.disk.text(`${HOME}/people-apart.json`)).toBe(NO_JOIN);
  });

  it('a backup that is put back in an empty folder gives the same rows and the same record', async () => {
    const texts = await recordTexts();
    const world = await worldOf(texts);
    const paths = Object.keys(dataOn(world.disk));
    for (const path of paths) world.disk.bytes.delete(`${HOME}/${path}`);
    expect(await restore(world)).toMatchObject({ applied: true, rowsOfOwner: [] });

    const same = createFilesFake({ texts: { [`${HOME}/memory/people.md`]: texts['memory/people.md'] ?? '', [`${HOME}/people-state.json`]: texts['people-state.json'] ?? '' } });
    expect(await updateTable({ files: same, home: HOME, spec: PEOPLE }, (book) => book)).toMatchObject({ value: { changed: false } });
    expect(await updateTable({ files: world.disk.files, home: HOME, spec: PEOPLE }, (book) => book)).toMatchObject({ value: { changed: false } });
  });
});
