import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { answerNewPlaces, showNewPlaces } from './new-places.ts';
import type { NewPlacesDeps, NewPlacesSummary } from './new-places.ts';

const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
const [FOUND, ANSWERS, CHOSEN] = [`${STORE}/.new-sources.json`, `${HOME}/new-places.json`, `${STORE}/.chosen-sources.json`];
const DAY = '2026-12-02T08:00:00.000Z';
const SITE = 'https://contoso.sharepoint.com/sites/Budget%20Team';

const entry = (kind: string, id: string, name: string, copy: ReadonlyArray<string>, more: object = {}): object => ({ kind, id, name, firstSeen: DAY, copy, ...more });
const BUDGET = entry('team', 't1', 'Budget', ['--team', 't1', '--site-url', SITE]);
const LAUNCH = entry('plan', 'p1', 'Launch', ['--plan', 'p1'], { parent: { kind: 'team', id: 't1', name: 'Budget' } });
const TRAVEL = entry('group', 'g1', 'Travel', ['--group-id', 'g1']);
const TRAVEL_TEAM = entry('team', 'g1', 'Travel', ['--team', 'g1']);
const CANTEEN = entry('site', 's1', 'Canteen', ['--site-id', 's1'], { siteUrl: 'https://contoso.sharepoint.com/sites/canteen' });

type Held = { readonly kind: string; readonly id?: string; readonly webUrl?: string; readonly state?: object };
// A store always has one team, so that a new team is a question.
const SALES: Held = { kind: 'team', id: 't0' };

type World = { readonly deps: NewPlacesDeps; readonly files: FilesFake; readonly started: ReadonlyArray<string>[] };
type Setting = { readonly held?: ReadonlyArray<Held>; readonly chosen?: object; readonly answers?: string };

const worldOf = (found: ReadonlyArray<object>, { held = [], chosen, answers }: Setting = {}): World => {
  const folders = [SALES, ...held].map((source, at) => ({ folder: `Source ${at}`, source }));
  const files = createFilesFake({
    entries: { [STORE]: folders.map(({ folder }) => ({ name: folder, isFolder: true, modifiedAt: DAY })) },
    texts: {
      [FOUND]: JSON.stringify({ version: 1, new: found }),
      [`${STORE}/.sync-settings.json`]: '{"since":"2026-11-01"}',
      ...(chosen !== undefined && { [CHOSEN]: JSON.stringify(chosen) }),
      ...(answers !== undefined && { [ANSWERS]: answers }),
      ...Object.fromEntries(folders.map(({ folder, source: { state, ...source } }) => [`${STORE}/${folder}/.sync-state.json`, JSON.stringify({ source, ...state })])),
    },
  });
  const started: ReadonlyArray<string>[] = [];
  const copy: NewPlacesDeps['copy'] = async (_, sources) => {
    started.push(sources);
    return ok({ background: true, pid: 7, startedAt: DAY, sources, marker: 'm', since: '2026-11-01' });
  };
  return { deps: { files, home: HOME, store: STORE, copy }, files, started };
};
const shownIn = async ({ deps }: World): Promise<Partial<NewPlacesSummary>> => {
  const shown = await showNewPlaces(deps);
  return shown.ok ? shown.value : {};
};
const askOf = async (world: World): Promise<NewPlacesSummary['ask']> => {
  const { ask = [] } = await shownIn(world);
  return ask;
};
const partsOf = async (world: World): Promise<ReadonlyArray<string>> => {
  const { parts = [] } = await shownIn(world);
  return parts;
};
const askedIn = async (world: World): Promise<ReadonlyArray<string>> => {
  const ask = await askOf(world);
  return ask.map(({ kind, id }) => `${kind} ${id}`);
};
const answersOf = ({ files }: World): string => files.written[ANSWERS] ?? '';

describe('a place that came into the copy after the look that named it', () => {
  it('is no question: a team with its files, a group, a plan and a notebook', async () => {
    const notebook = entry('notebook', 'n1', 'Ideas', ['--notebook', 'n1']);
    const held = [
      { kind: 'team', id: 't1' },
      { kind: 'site', id: 's9', webUrl: SITE },
      { kind: 'group', id: 'g1' },
      { kind: 'plan', id: 'p1' },
      { kind: 'notebook', id: 'n1' },
    ];
    expect(await askedIn(worldOf([BUDGET, LAUNCH, TRAVEL, notebook], { held }))).toEqual([]);
    // The same kinds, with other places in the copy.
    const others = held.map((one) => ({ ...one, id: `${one.id}x`, webUrl: '' }));
    expect(await askedIn(worldOf([BUDGET, LAUNCH, TRAVEL, notebook], { held: others }))).toEqual(['team t1', 'group g1', 'notebook n1']);
  });

  it('is a question on its files only, when only they are missing', async () => {
    const world = worldOf([BUDGET], { held: [{ kind: 'team', id: 't1' }] });
    expect(await askOf(world)).toEqual([{ id: 't1/files', kind: 'team', name: 'Budget', with: ['its files'] }]);
    await answerNewPlaces(world.deps, { yes: ['t1/files'], no: [] });
    expect(world.started).toEqual([['--site-url', SITE]]);
  });

  it('is a question with no files, when only its site is there, in each form of its address', async () => {
    for (const webUrl of [SITE, 'https://contoso.sharepoint.com/sites/budget team/', `${SITE.toUpperCase()}`]) {
      const world = worldOf([BUDGET], { held: [{ kind: 'site', id: 's9', webUrl }] });
      expect(await askOf(world)).toEqual([{ id: 't1', kind: 'team', name: 'Budget', with: [] }]);
      await answerNewPlaces(world.deps, { yes: ['t1'], no: [] });
      expect(world.started).toEqual([['--team', 't1']]);
    }
  });

  it('is not counted: a site by its id or its address, and a part', async () => {
    const other = { kind: 'site', id: 's0', webUrl: 'https://contoso.sharepoint.com/sites/50%' };
    const library = { kind: 'library', id: 'l1', name: 'Contracts', parent: { kind: 'site', id: 's0', name: 'Sales' } };
    const channel = { kind: 'channel', id: 'c1', name: 'Reviews', parent: { kind: 'team', id: 't2', name: 'Sales' } };
    expect(await shownIn(worldOf([CANTEEN, library, channel], { held: [other] }))).toMatchObject({ sitesToTell: 1, parts: ['the library Contracts', 'the channel Reviews'] });

    const parts = [
      { ...other, state: { drives: { l1: {} } } },
      { kind: 'team', id: 't2', state: { channels: { c1: {} } } },
    ];
    for (const site of [
      { kind: 'site', id: 's1' },
      { kind: 'site', id: 's8', webUrl: 'https://contoso.sharepoint.com/sites/Canteen' },
    ])
      expect(await shownIn(worldOf([CANTEEN, library, channel], { held: [site, ...parts] }))).toEqual({ ask: [], sitesToTell: 0, sites: [], parts: [] });
  });

  it('is no question when the owner chose it, and the copy waits for it', async () => {
    const library = { kind: 'library', id: 'l1', name: 'Contracts', parent: { kind: 'site', id: 's0', name: 'Sales' } };
    const known = {
      sources: [{ kind: 'team', id: 't1', name: 'Budget' }, { kind: 'site', id: 's9', name: 'Budget', webUrl: SITE, parts: [{ id: 'l1', name: 'x' }] }, { kind: 'site' }],
      asked: [],
    };
    const asked = {
      sources: [],
      asked: [
        { kind: 'team', name: 't1', ask: { teamId: 't1' } },
        { kind: 'site', name: SITE, ask: { siteUrl: SITE } },
        { kind: 'plan', name: 'every plan', ask: { every: ['plan'] } },
        {},
      ],
    };
    expect(await shownIn(worldOf([BUDGET, library], { held: [{ kind: 'site', id: 's0' }], chosen: known }))).toMatchObject({ ask: [], parts: [] });
    expect(await askedIn(worldOf([BUDGET], { chosen: asked }))).toEqual([]);
    expect(await askedIn(worldOf([BUDGET], { chosen: { sources: [], asked: [] } }))).toEqual(['team t1']);
  });
});

describe('a group that gets a team', () => {
  it('is a question on the team after a yes to the group, and each yes is for one of the two', async () => {
    const before = worldOf([TRAVEL]);
    await answerNewPlaces(before.deps, { yes: ['g1'], no: [] });

    const after = worldOf([TRAVEL_TEAM], { held: [{ kind: 'group', id: 'g1' }], answers: answersOf(before) });
    expect(await askedIn(after)).toEqual(['team g1']);
    await answerNewPlaces(after.deps, { yes: ['g1'], no: [] });
    expect(after.started).toEqual([['--team', 'g1']]);
    expect(await askedIn(after)).toEqual([]);
  });

  it('is no question after a no to the group: it is the same place for the owner', async () => {
    const before = worldOf([TRAVEL]);
    await answerNewPlaces(before.deps, { yes: [], no: ['g1'] });
    expect(JSON.parse(answersOf(before))).toMatchObject({ answers: { 'group:g1': 'no' } });

    const after = worldOf([TRAVEL_TEAM], { answers: answersOf(before) });
    expect(await askedIn(after)).toEqual([]);
  });

  it('is a question with no files, when the owner said no to the files of the group', async () => {
    const team = entry('team', 'g1', 'Travel', ['--team', 'g1', '--site-url', SITE]);
    const answers = JSON.stringify({ version: 1, answers: { 'group:g1': 'yes', 'group:g1/files': 'no' } });
    expect(await askOf(worldOf([team], { answers }))).toEqual([{ id: 'g1', kind: 'team', name: 'Travel', with: [] }]);
  });
});

describe('answers of an older form, by the id only', () => {
  it('keep each no, for both kinds, and a yes says nothing', async () => {
    const answers = JSON.stringify({ version: 1, firstLookTold: DAY, answers: { g1: 'no', t1: 'yes', s1: 'no' }, told: [] });
    for (const travel of [TRAVEL, TRAVEL_TEAM]) {
      const world = worldOf([BUDGET, travel, CANTEEN], { answers });
      expect(await askedIn(world)).toEqual(['team t1']);
      await answerNewPlaces(world.deps, { yes: ['t1'], no: [] });
      expect(JSON.parse(answersOf(world))).toMatchObject({ answers: { g1: 'no', s1: 'no', 'team:t1': 'yes' } });
      expect(await askedIn(world)).toEqual([]);
    }
  });
});

describe('a new notebook of a site', () => {
  it('is named only when the owner copies notebooks', async () => {
    const minutes = entry('notebook', 'n2', 'Minutes', ['--notebook', 'n2'], { parent: { kind: 'site', id: 's0', name: 'Sales' } });
    const [site, notebook] = [
      { kind: 'site', id: 's0' },
      { kind: 'notebook', id: 'n0' },
    ];
    expect(await partsOf(worldOf([minutes], { held: [site] }))).toEqual([]);
    expect(await partsOf(worldOf([minutes], { held: [site, notebook] }))).toEqual(['the notebook Minutes']);
  });
});
