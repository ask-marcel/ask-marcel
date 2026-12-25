import { describe, expect, it } from 'bun:test';
import type { Ran, Written } from '../test-helpers/late-world.ts';
import { chosenOf, createLateWorld } from '../test-helpers/late-world.ts';

// The digest shows the path of a note, and the folder in it can have another name than the source (`Teams/Sales-4f1c09ab`).
const record = (folder: string, text: string): Written => ({ path: `${folder}/.sync-state.json`, text, row: null });
const named = (folder: string, name: string): Written => record(folder, JSON.stringify({ version: 1, source: { kind: 'team', id: 't2', name } }));
const note = (folder: string): Written => ({ path: `${folder}/a.md`, row: {} });

const runWith = async (notes: ReadonlyArray<Written>): Promise<Ran> => {
  const world = createLateWorld();
  await world.sync('2026-12-01T07:00:00.000Z', { chosen: chosenOf([]), mails: [], notes: [note('Calendar/2026-12-01')] });
  await world.run('2026-12-01');
  return world.run('2026-12-02', { notes });
};
const lineOf = ({ digest }: Ran): string =>
  digest
    .split('\n')
    .find((line) => line.includes(' changed file: '))
    ?.replace(/^.* changed file: /, '') ?? '';

describe('a changed note in a folder that has another name than its source', () => {
  it('gives the name of the source in its row and after its path', async () => {
    const ran = await runWith([note('Teams/Sales-4f1c09ab/General'), named('Teams/Sales-4f1c09ab', 'Sales')]);

    expect(ran.changes).toMatchObject([{ path: 'Teams/Sales-4f1c09ab/General/a.md', sourceName: 'Sales' }]);
    expect(lineOf(ran)).toBe('Teams/Sales-4f1c09ab/General/a.md (the name of its source is "Sales")');
  });

  it.each<[string, string, ReadonlyArray<Written>]>([
    ['the folder has the name of its source', 'Teams/Sales/General', [named('Teams/Sales', 'Sales')]],
    ['the record is missing', 'Teams/Sales-4f1c09ab/General', []],
    ['the record is damaged', 'Teams/Sales-4f1c09ab/General', [record('Teams/Sales-4f1c09ab', '{"cut')]],
    ['the source has no folder below another one', 'Calendar/2026-12-02', [named('Calendar', 'My calendar')]],
  ])('gives the path only when %s', async (_, folder, records) => {
    const ran = await runWith([note(folder), ...records]);

    expect([ran.changes.map((change) => 'sourceName' in change), lineOf(ran)]).toEqual([[false], `${folder}/a.md`]);
  });
});
