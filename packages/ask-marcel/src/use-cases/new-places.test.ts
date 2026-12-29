import { describe, expect, it } from 'bun:test';
import { err, ok } from '../domain/result.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { answerNewPlaces, showNewPlaces } from './new-places.ts';
import type { NewPlacesDeps } from './new-places.ts';
import type { FolderEntry } from './ports/files.ts';

const [HOME, STORE] = ['work/.marcel', 'work/.marcel/store'];
const [FOUND, ANSWERS] = [`${STORE}/.new-sources.json`, `${HOME}/new-places.json`];
const DAY = '2026-12-02T08:00:00.000Z';

const entry = (kind: string, id: string, name: string, copy: ReadonlyArray<string>, parent?: object): object => ({
  kind,
  id,
  name,
  firstSeen: DAY,
  copy,
  ...(parent && { parent }),
});
const BUDGET = entry('team', 't1', 'Budget', ['--team', 't1', '--site-url', 'https://contoso.sharepoint.com/sites/budget']);
const LAUNCH = entry('plan', 'p1', 'Launch', ['--plan', 'p1'], { kind: 'team', id: 't1', name: 'Budget' });
const TRAVEL = entry('group', 'g1', 'Travel', ['--group-id', 'g1']);
const CANTEEN = entry('site', 's1', 'Canteen', ['--site-id', 's1']);
const CHANNEL = { kind: 'channel', id: 'c1', name: 'Reviews', firstSeen: DAY, parent: { kind: 'team', id: 't0', name: 'Sales' } };
const LIBRARY = entry('library', 'l1', 'Contracts', ['--drive-id', 'l1'], { kind: 'site', id: 's0', name: 'Sales' });

const foundText = (...found: ReadonlyArray<object>): string => JSON.stringify({ version: 1, firstLook: { at: DAY, notCopied: 12 }, new: found });
const folder = (name: string): FolderEntry => ({ name, isFolder: true, modifiedAt: DAY });
const FOLDERS: Readonly<Record<string, string>> = { team: 'Teams', plan: 'Planner', site: 'SharePoint sites', notebook: 'OneNote', mailbox: 'Mailbox' };

type Started = { readonly window: unknown; readonly sources: ReadonlyArray<string> };
type World = { readonly deps: NewPlacesDeps; readonly files: FilesFake; readonly started: Started[] };
type Setting = {
  readonly kinds?: ReadonlyArray<string>;
  readonly settings?: string;
  readonly answers?: string;
  readonly isBusy?: boolean;
  readonly said?: object;
  readonly seed?: FilesFakeSeed;
};

const worldOf = (
  found: string | undefined,
  { kinds = ['team', 'plan', 'site'], settings = '{"since":"2026-11-01"}', answers, isBusy = false, said = {}, seed = {} }: Setting = {}
): World => {
  const files = createFilesFake({
    ...seed,
    entries: { [STORE]: kinds.map((kind) => folder(FOLDERS[kind] ?? kind)) },
    texts: {
      ...(found !== undefined && { [FOUND]: found }),
      ...(answers !== undefined && { [ANSWERS]: answers }),
      [`${STORE}/.sync-settings.json`]: settings,
      ...Object.fromEntries(kinds.map((kind) => [`${STORE}/${FOLDERS[kind]}/.sync-state.json`, JSON.stringify({ source: { kind, name: 'Sales' } })])),
    },
  });
  const started: Started[] = [];
  const copy: NewPlacesDeps['copy'] = async (window, sources) => {
    if (isBusy) return err({ step: 'store-setup', cause: 'sync-running', message: 'a store sync runs' });
    started.push({ window, sources });
    return ok({ background: true, pid: 7, startedAt: DAY, sources, marker: 'm', since: '2026-11-01', ...said });
  };
  return { deps: { files, home: HOME, store: STORE, copy }, files, started };
};
const answersIn = ({ files }: World): unknown => (JSON.parse(files.written[ANSWERS] ?? '{}') as { readonly answers?: unknown }).answers;
const askedIn = async ({ deps }: World): Promise<ReadonlyArray<string>> => {
  const shown = await showNewPlaces(deps);
  return shown.ok ? shown.value.ask.map(({ name }) => name) : [shown.error.cause];
};

describe('what is new in Microsoft 365', () => {
  it('a new team is one question, with its files and its plan', async () => {
    const world = worldOf(foundText(BUDGET, LAUNCH, TRAVEL));
    const shown = await showNewPlaces(world.deps);

    expect(shown.ok && shown.value).toEqual({
      firstLook: 12,
      ask: [
        { id: 't1', kind: 'team', name: 'Budget', with: ['its files', 'the plan Launch'] },
        { id: 'g1', kind: 'group', name: 'Travel', with: [] },
      ],
      sitesToTell: 0,
      sites: [],
      parts: [],
    });
    expect(world.started).toEqual([]);
  });

  it('sites with no team, new parts and the number of the first look are said one time', async () => {
    const { deps } = worldOf(foundText(CANTEEN, CHANNEL, LIBRARY));
    const [first, second] = [await showNewPlaces(deps), await showNewPlaces(deps)];
    const sites = [{ id: 's1', name: 'Canteen' }];

    expect(first.ok && first.value).toEqual({ firstLook: 12, ask: [], sitesToTell: 1, sites, parts: ['the channel Reviews', 'the library Contracts'] });
    expect(second.ok && second.value).toEqual({ ask: [], sitesToTell: 0, sites, parts: [] });
  });

  it('a kind that the owner does not copy is no question', async () => {
    const found = foundText(BUDGET, LAUNCH, TRAVEL);
    expect(await askedIn(worldOf(found, { kinds: ['mailbox'] }))).toEqual([]);
    expect(await askedIn(worldOf(found, { kinds: ['plan'] }))).toEqual(['Launch']);
    const shown = await showNewPlaces(worldOf(foundText(BUDGET, LAUNCH), { kinds: ['team'] }).deps);
    expect(shown.ok && shown.value.ask).toMatchObject([{ name: 'Budget', with: ['its files'] }]);
  });

  it('a notebook of the owner is a question, and a notebook of a site is a part', async () => {
    const mine = entry('notebook', 'n1', 'Ideas', ['--notebook', 'n1']);
    const inside = entry('notebook', 'n2', 'Minutes', ['--notebook', 'n2'], { kind: 'site', id: 's0', name: 'Sales' });
    const shown = await showNewPlaces(worldOf(foundText(mine, inside), { kinds: ['notebook'] }).deps);
    expect(shown.ok && shown.value).toMatchObject({ ask: [{ name: 'Ideas' }], parts: ['the notebook Minutes'] });
  });

  it('a team or a group is a question when the copy has one of the two', async () => {
    const files = createFilesFake({
      entries: { [STORE]: [folder('Group inboxes')] },
      texts: { [FOUND]: foundText(BUDGET, TRAVEL), [`${STORE}/Group inboxes/.sync-state.json`]: '{"source":{"kind":"group","name":"Sales"}}' },
    });
    const shown = await showNewPlaces({ ...worldOf(undefined).deps, files });
    expect(shown.ok && shown.value.ask).toMatchObject([{ name: 'Budget' }, { name: 'Travel' }]);
  });

  it('a channel of a new team comes with that team, and is not named alone', async () => {
    const inside = { ...CHANNEL, parent: { kind: 'team', id: 't1', name: 'Budget' } };
    const shown = await showNewPlaces(worldOf(foundText(BUDGET, inside)).deps);
    expect(shown.ok && shown.value).toMatchObject({ ask: [{ name: 'Budget' }], parts: [] });
  });

  it('a store that holds all at the first look gives no number', async () => {
    const shown = await showNewPlaces(worldOf(JSON.stringify({ version: 1, firstLook: { at: DAY, notCopied: 0 }, new: [] })).deps);
    expect(shown).toStrictEqual(ok({ ask: [], sitesToTell: 0, sites: [], parts: [] }));
  });

  it('an answer that is neither yes nor no counts as none', async () => {
    const answers = JSON.stringify({ version: 1, firstLookTold: DAY, answers: { t1: 'perhaps', g1: 'no' }, told: 'c1' });
    const world = worldOf(foundText(BUDGET, TRAVEL), { answers });
    expect(await askedIn(world)).toEqual(['Budget']);
    // Nothing new was said, so the file stays as it is.
    expect(world.files.written).toEqual({});
  });

  it('no look yet, a damaged file and a file of a later version give no question', async () => {
    for (const text of [undefined, 'not JSON', JSON.stringify({ version: 2, new: [BUDGET] })]) {
      const world = worldOf(text);
      const shown = await showNewPlaces(world.deps);
      expect(shown).toEqual(ok({ ask: [], sitesToTell: 0, sites: [], parts: [] }));
      expect(world.files.written).toEqual({});
    }
  });

  it('an entry with words that are not its flags is no question, and a name is one short line', async () => {
    const bad = [['--out', '/x'], ['--team'], ['--team', '--yes'], ['--team', ''], ['--team', 7], 'text'].map((copy, at) => ({ ...BUDGET, id: `b${at}`, copy }));
    const long = entry('team', 't9', `Bud\u{202E}get\n${'x'.repeat(200)}`, ['--team', 't9']);
    const asked = await askedIn(worldOf(foundText(...bad, { kind: 'team' }, long)));
    expect(asked).toEqual([`Budget ${'x'.repeat(73)}`]);
  });
});

describe('the answer of the owner', () => {
  it('a yes starts the copy in the background with the first day of the store, and is not asked again', async () => {
    const world = worldOf(foundText(BUDGET, LAUNCH, TRAVEL));
    const done = await answerNewPlaces(world.deps, { yes: ['t1'], no: ['g1'] });

    expect(done).toEqual(ok({ copying: ['Budget'], never: ['Travel'], startedAt: DAY }));
    expect(world.started).toEqual([{ window: { since: '2026-11-01' }, sources: ['--team', 't1', '--site-url', 'https://contoso.sharepoint.com/sites/budget', '--plan', 'p1'] }]);
    expect(answersIn(world)).toEqual({ 'group:g1': 'no', 'team:t1': 'yes', 'team:t1/files': 'yes', 'plan:p1': 'yes' });
    expect(await askedIn(world)).toEqual([]);
  });

  it('a no copies nothing, and covers a plan that comes later in the same team', async () => {
    const world = worldOf(foundText(BUDGET));
    expect(await answerNewPlaces(world.deps, { yes: [], no: ['t1'] })).toEqual(ok({ copying: [], never: ['Budget'] }));
    expect(world.started).toEqual([]);
    const later = worldOf(foundText(BUDGET, LAUNCH), { answers: world.files.written[ANSWERS] ?? '' });
    expect(await askedIn(later)).toEqual([]);
  });

  it('the files of a team that come after the yes to the team are a new question, asked one time', async () => {
    const site = ['--site-url', 'https://contoso.sharepoint.com/sites/budget'];
    const early = worldOf(foundText(entry('team', 't1', 'Budget', ['--team', 't1'])));
    await answerNewPlaces(early.deps, { yes: ['t1'], no: [] });

    const late = worldOf(foundText(entry('team', 't1', 'Budget', site)), { answers: early.files.written[ANSWERS] ?? '' });
    const shown = await showNewPlaces(late.deps);
    expect(shown.ok && shown.value.ask).toEqual([{ id: 't1/files', kind: 'team', name: 'Budget', with: ['its files'] }]);
    expect(late.started).toEqual([]);

    await answerNewPlaces(late.deps, { yes: ['t1/files'], no: [] });
    expect(late.started).toEqual([{ window: { since: '2026-11-01' }, sources: site }]);
    expect(answersIn(late)).toEqual({ 'team:t1': 'yes', 'team:t1/files': 'yes' });
    expect(await askedIn(late)).toEqual([]);
  });

  it('the files of a group that the owner refused, or that he refuses alone, are no question again', async () => {
    const group = foundText(entry('group', 'g1', 'Travel', ['--site-url', 'https://contoso.sharepoint.com/sites/travel']));
    const refused = worldOf(group, { answers: '{"version":1,"answers":{"g1":"no"}}' });
    expect(await askedIn(refused)).toEqual([]);

    const world = worldOf(group);
    expect(await askedIn(world)).toEqual(['Travel']);
    await answerNewPlaces(world.deps, { yes: [], no: ['g1/files'] });
    expect(await askedIn(world)).toEqual([]);
  });

  it('a yes for a site that the owner named copies it', async () => {
    const world = worldOf(foundText(CANTEEN), { settings: '{"sinceDays":30}' });
    expect(await answerNewPlaces(world.deps, { yes: ['s1'], no: [] })).toMatchObject({ ok: true, value: { copying: ['Canteen'] } });
    expect(world.started).toEqual([{ window: { sinceDays: 30 }, sources: ['--site-id', 's1'] }]);
  });

  it('the lines on the zone of the store go to the owner', async () => {
    for (const said of [{ zoneKept: 'the store keeps UTC' }, { zoneChanged: 'the store gets Europe/Paris' }]) {
      const world = worldOf(foundText(TRAVEL), { said });
      expect(await answerNewPlaces(world.deps, { yes: ['g1'], no: [] })).toEqual(ok({ copying: ['Travel'], never: [], startedAt: DAY, ...said }));
    }
  });

  it('a yes whose copy did not start is asked again, and the no of the same answer stays', async () => {
    const world = worldOf(foundText(BUDGET, TRAVEL), { isBusy: true });
    expect(await answerNewPlaces(world.deps, { yes: ['t1'], no: ['g1'] })).toMatchObject({ ok: false, error: { cause: 'sync-running' } });
    expect(answersIn(world)).toEqual({ 'group:g1': 'no' });
    expect(await askedIn(world)).toEqual(['Budget']);
  });

  it('an id that is not in the question changes nothing', async () => {
    for (const text of [undefined, foundText(BUDGET, CHANNEL)]) {
      const world = worldOf(text);
      const done = await answerNewPlaces(world.deps, { yes: ['t1', 'c1'], no: [] });
      expect(done).toMatchObject({ ok: false, error: { step: 'newPlaces', cause: 'unknown-place', message: expect.stringContaining('run new-places again') as unknown } });
      expect([world.started, world.files.written]).toEqual([[], {}]);
    }
  });

  it('a store with no first day copies nothing', async () => {
    const world = worldOf(foundText(BUDGET), { settings: '{}' });
    expect(await answerNewPlaces(world.deps, { yes: ['t1'], no: [] })).toMatchObject({ ok: false, error: { cause: 'no-window' } });
    expect(world.started).toEqual([]);
  });

  it('answers that cannot be read or kept stop the command', async () => {
    const unread = worldOf(foundText(BUDGET), { seed: { failReadAt: [ANSWERS] } });
    expect(await showNewPlaces(unread.deps)).toMatchObject({ ok: false, error: { cause: 'read-failed' } });
    expect(await answerNewPlaces(unread.deps, { yes: ['t1'], no: [] })).toMatchObject({ ok: false, error: { cause: 'read-failed' } });
    const full = worldOf(foundText(BUDGET, TRAVEL), { seed: { failWriteAt: [ANSWERS] } });
    expect(await showNewPlaces(full.deps)).toMatchObject({ ok: false, error: { cause: 'write-failed' } });
    expect(await answerNewPlaces(full.deps, { yes: ['t1'], no: ['g1'] })).toMatchObject({ ok: false, error: { cause: 'write-failed' } });
    expect(full.started).toEqual([]);
    expect(await answerNewPlaces(full.deps, { yes: ['t1'], no: [] })).toMatchObject({ ok: false, error: { cause: 'write-failed' } });
  });
});
