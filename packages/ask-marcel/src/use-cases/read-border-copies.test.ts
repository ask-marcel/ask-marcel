import { describe, expect, it } from 'bun:test';
import { jsonFieldsOf } from '../domain/utilities/json-fields.ts';
import type { LateWorld, Ran, Written } from '../test-helpers/late-world.ts';
import { chosenOf, createLateWorld, HOME } from '../test-helpers/late-world.ts';

// Two steps of `changes` look if something is older than the last plan: a post that came a second time, and an old file that was
// only copied again. After a small plan, a post or a file from after the last complete update was in no plan yet.

// The last complete update, then a change at Microsoft 365, then the small plan at 08:00:01.
const [REST, BETWEEN, OLD] = ['2026-12-01T07:30:00.000Z', '2026-12-01T07:50:00Z', '2026-12-01T07:29:59Z'];
const [FIRST, SECOND, FILE] = ['Teams/Sales/Deals/p1.md', 'Teams/Sales-4f1c09ab/Deals/p1.md', 'SharePoint sites/Offers/Documents/Seats.csv.md'];
const DAY = '2026-12-02';

const recordOf = (folder: string, id: string): Written => ({
  path: `${folder}/.sync-state.json`,
  text: JSON.stringify({ version: 1, source: { kind: 'team', id, name: 'Sales' }, channels: {} }),
  row: null,
});
const post = (path: string, at: string): Written => ({
  path,
  text: ['---', `last_modified: "${at}"`, 'team_id: t2', 'post_id: "p1"', '---', '', 'Hello.'].join('\n'),
  row: null,
});
const rowOf = (at: string): Written => {
  const row = { run: `${DAY}T07:00:00.000Z`, path: SECOND, key: 'p1', kind: 'added', when: at };
  return { path: `_runs/${DAY}T07-00-00.000Z/changes.jsonl`, text: `${JSON.stringify(row)}\n`, row: null };
};

// `isSmall`: the plan of 1 December came from a small fetch, so the state keeps the border as `done` writes it.
const afterPlan = async (isSmall: boolean, notes: ReadonlyArray<Written> = []): Promise<LateWorld> => {
  const world = createLateWorld();
  await world.sync('2026-12-01T07:00:00.000Z', { chosen: chosenOf([]), mails: [], notes });
  await world.run('2026-12-01');
  const path = `${HOME}/state.json`;
  const state = await world.files.readText(path);
  if (isSmall && state.ok) await world.files.writeText(path, JSON.stringify({ ...jsonFieldsOf(state.value), restAsOf: REST }));
  return world;
};

const runWith = async (isSmall: boolean, at: string): Promise<Ran> => {
  const world = await afterPlan(isSmall, [recordOf('Teams/Sales', 't1'), post(FIRST, at)]);
  return world.run(DAY, { notes: [recordOf('Teams/Sales-4f1c09ab', 't2'), post(SECOND, at), rowOf(at)] });
};

const digestWith = async (isSmall: boolean, at: string): Promise<string> => {
  const world = await afterPlan(isSmall);
  const file = { path: FILE, text: ['---', `last_modified: "${at}"`, '---', '', 'The text.'].join('\n'), row: null };
  const { paths, digest } = await world.run(DAY, { notes: [file] });
  expect(paths).toEqual([FILE]);
  return digest;
};

describe('a post that came a second time, in the folder of its own team', () => {
  it('is news when it is from after the last complete update: the small plan did not have it', async () => {
    const { paths, digest } = await runWith(true, BETWEEN);

    expect(paths).toEqual([SECOND]);
    expect(digest).not.toContain('came a second time');
  });

  it('is only counted when it is older than that update, or when the plan was a complete one', async () => {
    for (const { paths, digest } of [await runWith(true, OLD), await runWith(false, BETWEEN)]) {
      expect(paths).toEqual([]);
      expect(digest).toContain('1 older item came a second time');
    }
  });
});

describe('a file with no row in the change file', () => {
  const SENTENCE = 'did not change in Microsoft 365 since the last plan';

  it('has no mark of an older file when it changed after the last complete update', async () => {
    expect(await digestWith(true, BETWEEN)).not.toContain(SENTENCE);
  });

  it('has the mark when it is older than that update, or when the plan was a complete one', async () => {
    expect(await digestWith(true, OLD)).toContain(SENTENCE);
    expect(await digestWith(false, BETWEEN)).toContain(SENTENCE);
  });
});
