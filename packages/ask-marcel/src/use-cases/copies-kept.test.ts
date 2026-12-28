import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

// With a size limit a prune also deletes the copies in `_archive/`, by the day in the name of their folder. The owner must know until
// when he can take his words out.
const [WORKSPACE, HOME, STORE] = ['work', 'work/.marcel', 'work/.marcel/store'];
const [COLLECT, TEXT, AT] = [`${HOME}/collect.json`, `${HOME}/plan-text.json`, '2026-12-09T08:00:00.000Z'];

// The line on the copies. `runs`: the folders of the copies that each run made, two notes in each run.
const lineWith = async (runs: ReadonlyArray<ReadonlyArray<string>>, limit?: string, settings = '{}'): Promise<string | undefined> => {
  const files = createFilesFake({
    folders: { [WORKSPACE]: [] },
    entries: { [STORE]: [{ name: 'Mailbox', isFolder: true, modifiedAt: AT }] },
    texts: {
      [TEXT]: '{}',
      [COLLECT]: JSON.stringify({ ok: true, startedAt: AT, endedAt: AT, sources: [], agentPlugins: [] }),
      [`${HOME}/changed-notes.json`]: JSON.stringify({ runs: runs.map((folders, nr) => ({ at: `2026-12-09T07:0${nr}:00.000Z`, count: 2, folders })) }),
      [`${STORE}/.sync-settings.json`]: settings,
      ...(limit !== undefined && { [`${HOME}/store-prune.json`]: limit }),
    },
  });
  const places = { workspace: WORKSPACE, home: HOME, store: STORE, version: '0.1.0', computerZone: 'Europe/Paris' };
  const made = await createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(AT, 0), logger: createLoggerFake(), ...places })(COLLECT, TEXT);
  if (!made.ok) throw new Error(made.error.message);
  return (files.written[made.value.file] ?? '').split('\n').find((one) => one.startsWith('- **Copies of notes'));
};
// The end of it, after the names of the folders.
const endOfLine = async (folders: ReadonlyArray<string>, limit?: string, settings?: string): Promise<string | undefined> => {
  const line = await lineWith([folders], limit, settings);
  return line?.slice(line.lastIndexOf('`') + 1);
};

const LIMIT = JSON.stringify({ days: 30, keepFolders: [] });
const [DAY_8, DAY_9] = ['_archive/2026-12-08', '_archive/2026-12-09'];

describe('the line on the copies of notes, with a size limit', () => {
  it('says until when the copies stay', async () => {
    const text = '. Your copy keeps only the last 30 days, so they stay there until 2027-01-07. A copy with your own words stays after that day too.';

    expect(await endOfLine([DAY_8], LIMIT)).toBe(text);
    expect(await endOfLine([`${DAY_8}-2`, DAY_8], LIMIT)).toBe(text);
  });

  it('gives the day of the oldest copies when there are more days', async () => {
    expect(await endOfLine([DAY_9, DAY_8], LIMIT)).toBe(
      '. Your copy keeps only the last 30 days, so the oldest of them stay there until 2027-01-07. A copy with your own words stays after that day too.'
    );
  });

  it('names no copy that a short limit already deleted, and does not count it', async () => {
    const [two, one] = [JSON.stringify({ days: 2 }), JSON.stringify({ days: 1 })];
    const both = await lineWith([['_archive/2026-12-06'], ['_archive/2026-12-07']], two);

    expect(both).toContain('changed: 2 notes**');
    expect(both).not.toContain('2026-12-06');
    expect(both).toContain('only the last 2 days, so they stay there until 2026-12-09.');
    expect(await lineWith([['_archive/2026-12-06']], two)).toBeUndefined();
    expect(await endOfLine([DAY_8], one)).toContain('only the last day, so they stay there until 2026-12-09.');
  });

  it('names only the copies that are left of a run that made some on two days', async () => {
    const line = await lineWith([['_archive/2026-12-06', '_archive/2026-12-07']], JSON.stringify({ days: 2 }));

    expect(line).toContain('changed: up to 2 notes**');
    expect(line).not.toContain('2026-12-06');
    expect(line).toContain('so they stay there until 2026-12-09.');
  });

  it.each([
    ['there is no limit', [DAY_8], undefined, '{}'],
    ['the limit cannot be read', [DAY_8], '{"days":"soon"}', '{}'],
    ['the clean-up leaves the archive out', [DAY_8], LIMIT, '{"pruneSkip":["archive"]}'],
    ['the name of the folder has no day', ['_archive/old'], LIMIT, '{}'],
  ])('says no day when %s', async (_name, folders, limit, settings) => {
    expect(await endOfLine(folders, limit, settings)).toBe('.');
  });
});
