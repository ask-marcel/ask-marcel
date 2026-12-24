import { describe, expect, it } from 'bun:test';
import type { LateWorld, Ran, Written } from '../test-helpers/late-world.ts';
import { chosenOf, createLateWorld } from '../test-helpers/late-world.ts';

// Stories over several days that nobody wrote by hand: sources that are missing, that come, and that Microsoft refuses for
// good, while people change the items at the source. The one check: each change that the sync tool wrote is in exactly one
// closed run, as an item of it or in the count of the older items, and only an item that is older is in that count.

// The same numbers for the same seed (mulberry32).
const chanceOf = (seed: number): (() => number) => {
  const state = { value: seed };
  return () => {
    state.value = (state.value + 0x6d_2b_79_f5) % 4_294_967_296;
    const first = Math.imul(state.value ^ (state.value >>> 15), 1 | state.value);
    const second = (first + Math.imul(first ^ (first >>> 7), 61 | first)) ^ first;
    return ((second ^ (second >>> 14)) >>> 0) / 4_294_967_296;
  };
};

type Item = { readonly path: string; changedAt: number; copiedAt: number | undefined };
type Source = { readonly entry: object; readonly part?: string; readonly hasTimes: boolean; readonly items: Item[]; status: 'missing' | 'refused' | 'there' };

const [DAY, FIRST_DAY] = [86_400_000, Date.parse('2026-12-01T07:00:00.000Z')];
const BORDER = Date.parse('2026-11-29T00:00:00.000Z');
const SINCE = '2026-12-01';
const DAYS = ['2026-12-01', '2026-12-02', '2026-12-03'];

const sourceOf = (entry: object, folder: string, hasTimes = true, part?: string): Source => ({
  entry,
  hasTimes,
  ...(part !== undefined && { part }),
  items: Array.from({ length: 4 }, (_, index) => ({ path: `${folder}/item-${index}.md`, changedAt: FIRST_DAY - index * 2 * DAY, copiedAt: undefined })),
  status: 'missing',
});
// Folders with the names of the store: a plan `North` and a team `North`, a site whose folder has another name than the list says.
const sourcesOf = (): ReadonlyArray<Source> => [
  sourceOf({ kind: 'calendar', name: 'Calendar' }, 'Calendar/2026-12-09'),
  sourceOf({ kind: 'plan', name: 'every plan' }, 'Planner/North/To do', false, 'North'),
  sourceOf({ kind: 'plan', name: 'every plan' }, 'Planner/South/To do', false, 'South'),
  sourceOf({ kind: 'team', name: 'North' }, 'Teams/North/General/2026-10-01', true, 'General'),
  sourceOf({ kind: 'team', name: 'North' }, 'Teams/North/Deals/2026-10-01', true, 'Deals'),
  sourceOf({ kind: 'site', name: 'Offers: 2026' }, 'SharePoint sites/Offers 2026/Documents'),
  sourceOf({ kind: 'site', name: 'your OneDrive', ask: { onedrive: true } }, 'OneDrive/Sam Lee'),
  sourceOf({ kind: 'site', name: 'Workshop' }, 'Loop workspaces/Workshop'),
  sourceOf({ kind: 'notebook', name: 'Notes' }, 'OneNote/Notes/Ideas'),
  sourceOf({ kind: 'todo', name: 'Home' }, 'To Do/Home/undated'),
];

const refused = (status: Source['status']): object => (status === 'refused' ? { refused: DAYS } : { reason: 'failed at list: HTTP 429' });
// The list of the sync tool: a source with parts names only the parts that are missing.
const listOf = (sources: ReadonlyArray<Source>): string => {
  const open = sources.filter(({ status }) => status !== 'there');
  const named = Map.groupBy(open, ({ entry }) => JSON.stringify(entry));
  const entries = [...named].map(([entry, parts]) => {
    const list = parts.flatMap(({ part, status }) => (part === undefined ? [] : { name: part, ...refused(status) }));
    return { ...JSON.parse(entry), since: SINCE, ...(list.length > 0 ? { parts: list } : refused(parts[0]?.status ?? 'missing')) };
  });
  return chosenOf(entries);
};

const textOf = ({ changedAt }: Item, hasTimes: boolean): string => (hasTimes ? `---\nlast_modified: "${new Date(changedAt).toISOString()}"\n---\n` : '---\ntitle: "A card"\n---\n');

// What an update writes: each item of the sources that are there and that it did not copy as it is now.
const copyOf = (sources: ReadonlyArray<Source>): ReadonlyArray<Written & { readonly changedAt: number }> =>
  sources
    .filter(({ status }) => status === 'there')
    .flatMap(({ items, hasTimes }) =>
      items
        .filter((item) => item.copiedAt !== item.changedAt)
        .map((item) => {
          const row = { kind: item.copiedAt === undefined ? 'added' : 'updated', when: hasTimes ? new Date(item.changedAt).toISOString() : null };
          item.copiedAt = item.changedAt;
          return { path: item.path, text: textOf(item, hasTimes), row, changedAt: item.changedAt };
        })
    );

const countIn = ({ digest }: Ran): number =>
  (/^- Older items that came with the first copy: (.+?)\. They/m.exec(digest)?.[1] ?? '').matchAll(/: (\d+)/g).reduce((sum, [, count]) => sum + Number(count), 0);

type Night = { readonly world: LateWorld; readonly sources: ReadonlyArray<Source>; readonly chance: () => number; readonly day: number };

// People change items, and each missing source comes, is refused for good, or stays missing.
const nightOf = ({ sources, chance, day }: Omit<Night, 'world'>): void => {
  for (const source of sources) {
    for (const item of source.items) if (chance() < 0.15) item.changedAt = FIRST_DAY + (day - 1) * DAY + Math.floor(chance() * 12) * 3_600_000;
    if (source.status !== 'there' && chance() < 0.3) source.status = 'there';
    if (source.status === 'missing' && day > 3 && chance() < 0.2) source.status = 'refused';
  }
};

type Open = ReadonlyMap<string, number>;
// What is wrong in one run. `open`: the items that the sync tool wrote after the last closed run, with the time of the change.
const faultsIn = (ran: Ran, open: Open): ReadonlyArray<string> => {
  const hidden = [...open].filter(([path]) => !ran.paths.includes(path));
  const checks: ReadonlyArray<readonly [boolean, string]> = [
    [new Set(ran.paths).size === ran.paths.length, 'an item two times'],
    [ran.paths.every((path) => open.has(path)), 'an item that did not change'],
    [hidden.length === countIn(ran), `${hidden.length} are not shown, and the digest counts ${countIn(ran)}`],
    [!ran.summary.nothingNew || open.size === 0, `no plan tells of ${open.size} changes`],
    ...hidden.map(([path, changedAt]) => [changedAt < BORDER, `${path} is news and is not shown`] as const),
  ];
  return checks.flatMap(([isGood, fault]) => (isGood ? [] : fault));
};

// The changes of one story that a closed run tells not one time, or that it counts and that are not older.
const faultsOf = async (seed: number): Promise<ReadonlyArray<string>> => {
  const [world, sources, chance] = [createLateWorld(), sourcesOf(), chanceOf(seed)];
  for (const source of sources) if (chance() < 0.4) source.status = 'there';
  await world.sync('2026-12-01T07:00:00.000Z', { chosen: listOf(sources), mails: [], notes: copyOf(sources) });
  await world.run('2026-12-01');
  const open = new Map<string, number>();
  const faults: string[] = [];
  for (let day = 2; day <= 9; day += 1) {
    nightOf({ sources, chance, day });
    // Sometimes a set-up in the background brings a part of it, before the run of the skill.
    const early = chance() < 0.2 ? copyOf(sources) : [];
    await world.sync(`2026-12-0${day - 1}T20:00:00.000Z`, { chosen: listOf(sources), notes: early });
    const [isClosed, isRunLost] = [chance() < 0.7 || day === 9, chance() < 0.1];
    const notes = copyOf(sources);
    const ran = await world.run(`2026-12-0${day}`, { chosen: listOf(sources), notes, isRunLost }, isClosed);
    for (const { path, changedAt } of [...early, ...notes]) open.set(path, changedAt);
    faults.push(...faultsIn(ran, open).map((fault) => `story ${seed}, day ${day}: ${fault}`));
    if (isClosed) open.clear();
  }
  return faults;
};

// One test for each story, so that a busy computer cannot come near the time limit of a test. `LATE_STORIES=150 bun test late-stories`
// runs more of them, on order.
const STORIES = Number(process.env['LATE_STORIES'] ?? 24);

describe('the changes of a first copy that comes in parts', () => {
  it.each(Array.from({ length: STORIES }, (_, seed) => seed))('story %i: each change is told one time, or counted as an older item', async (seed) => {
    expect(await faultsOf(seed)).toEqual([]);
  });
});
