import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import type { Seed } from '../test-helpers/first-copy-world.ts';
import { ASKED, checked, CHOSEN, chosenText, deps, diskOf, first, HOME, NOW, STORE } from '../test-helpers/first-copy-world.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createCollect } from './collect.ts';
import type { NewPlacesDeps } from './new-places.ts';
import { answerNewPlaces } from './new-places.ts';
import { createPlan } from './plan.ts';

// After a yes, the command has the id of the place and the address of its files. The owner knows only its name.
const [TEAM, PLAN, SITE] = ['0d3b1c52-aaaa', 'xqQg5FS2', 'https://contoso.sharepoint.com/sites/budget'];
const TRAVEL = 'Travel [x](https://e.example) www.e.example';
const FOUND = {
  version: 1,
  new: [
    { kind: 'team', id: TEAM, name: 'Budget', copy: ['--team', TEAM, '--site-url', SITE] },
    { kind: 'plan', id: PLAN, name: 'Launch', copy: ['--plan', PLAN], parent: { kind: 'team', id: TEAM, name: 'Budget' } },
    { kind: 'group', id: 'g1', name: TRAVEL, copy: ['--group-id', 'g1'] },
  ],
};
const stateOf = (kind: string): string => JSON.stringify({ source: { kind, id: 'x0', name: 'Sales' } });
const waitingText = (...waiting: ReadonlyArray<ReadonlyArray<string>>): string => JSON.stringify({ waiting, settled: first.startedAt });

const copy: NewPlacesDeps['copy'] = async (_, sources) => ok({ background: true, pid: 7, startedAt: NOW, sources, marker: 'm', since: '2026-11-01' });

// `chosen`: the list of the sync tool, which it writes after the yes.
const afterYes = async ({ chosen, ...more }: Seed & { readonly chosen: string }): Promise<FilesFake> => {
  const texts = {
    [`${STORE}/.new-sources.json`]: JSON.stringify(FOUND),
    [`${STORE}/.sync-settings.json`]: '{"since":"2026-11-01"}',
    [`${STORE}/Teams/.sync-state.json`]: stateOf('team'),
    [`${STORE}/Planner/.sync-state.json`]: stateOf('plan'),
    'text.json': '{}',
    ...more.texts,
  };
  const files = diskOf({ folders: ['Teams', 'Planner'], ...more, texts });
  const done = await answerNewPlaces({ files, home: HOME, store: STORE, copy }, { yes: [TEAM, 'g1'], no: [] });
  if (!done.ok) throw new Error(done.error.message);
  await files.writeText(CHOSEN, chosen);
  return files;
};
const namesIn = async (files: FilesFake): Promise<ReadonlyArray<string>> => {
  const found = await checked(files);
  return (found?.notCopied ?? []).map(({ source }) => source);
};

const valueOf = <T>(result: { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: { readonly message: string } }): T => {
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
};

// The plan of a run whose update asks one time more for what did not come, and finds none of it.
const planAfterLastTry = async (files: FilesFake): Promise<ReadonlyArray<string>> => {
  const [done, lost] = [ok({ exitCode: 0, output: '' }), ok({ exitCode: 1, output: 'failed at findTeam: no team you belong to is that' })];
  const processes = { ...createProcessesFake(), run: async (command: ReadonlyArray<string>) => (command.includes('update') ? done : lost) };
  const collect = createCollect({ ...deps(files, createProcessesFake()), processes });
  const collected = valueOf(await collect([]));
  await files.writeText('collect.json', JSON.stringify(collected));
  const places = { workspace: 'work', home: HOME, store: STORE, version: '0.1.0', computerZone: 'Europe/Paris' };
  const plan = createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(NOW, 0), logger: createLoggerFake(), ...places });
  const { file } = valueOf(await plan('collect.json', 'text.json'));
  return (files.written[file] ?? '').split('\n');
};

describe('a new place that did not come after the yes', () => {
  it('has the name of the question, when the sync tool knows only its id', async () => {
    const files = await afterYes({
      chosen: chosenText({
        sources: [{ kind: 'team', id: 't5', name: 'Sales', parts: [{ id: 'c1', name: 'General' }] }],
        asked: [
          { kind: 'team', name: TEAM, ask: { teamId: TEAM } },
          { kind: 'site', name: SITE, ask: { siteUrl: SITE }, of: [{ id: 'd1', name: 'Documents' }] },
        ],
      }),
    });

    expect(await namesIn(files)).toEqual(['Sales (General)', 'Budget', 'the files of Budget (Documents)']);
  });

  it('has it when Microsoft refuses it for good, and when the sync tool did not hear of it', async () => {
    const refused = { kind: 'plan', name: PLAN, ask: { planId: PLAN }, refused: ['2026-11-01', '2026-11-02', '2026-11-03'] };
    const waiting = waitingText(['--team', TEAM], ['--site-url', SITE], ['--group-id', 'g1'], ['--team', 'Garden']);
    const files = await afterYes({ sync: first, texts: { [ASKED]: waiting }, chosen: chosenText({ asked: [refused] }) });

    expect(await namesIn(files)).toEqual(['Budget', 'the files of Budget', TRAVEL, 'Garden']);
    const lines = await planAfterLastTry(files);
    expect(lines.join('\n')).toContain('Launch');
    expect(lines.join('\n')).not.toContain('https://e.example');
    expect(lines.join('\n')).not.toContain(PLAN);
  });

  it('has it in the plan when the last try did not find it, and no name is a link there', async () => {
    const files = await afterYes({ sync: first, texts: { [ASKED]: waitingText(['--team', TEAM], ['--group-id', 'g1']) }, chosen: chosenText({}) });
    const lines = await planAfterLastTry(files);
    const sources = lines.find((line) => line.startsWith('- Sources: ')) ?? '';

    expect(sources).toContain('the first copy of Budget failed (Ask Marcel did not find it.');
    expect(sources).toContain(String.raw`the first copy of Travel \[x\](https:\//e.example) www\.e.example failed`);
    expect(lines.join('\n')).not.toContain(TEAM);
  });
});

it('a no keeps the answer, and no name of the place', async () => {
  const files = diskOf({
    folders: ['Teams', 'Planner'],
    texts: {
      [`${STORE}/.new-sources.json`]: JSON.stringify(FOUND),
      [`${STORE}/Teams/.sync-state.json`]: stateOf('team'),
    },
  });

  expect(await answerNewPlaces({ files, home: HOME, store: STORE, copy }, { yes: [], no: [TEAM] })).toMatchObject({ ok: true });
  const kept = files.written[`${HOME}/new-places.json`] ?? '';
  expect(kept).toContain(TEAM);
  expect(kept).not.toContain('Budget');
});
