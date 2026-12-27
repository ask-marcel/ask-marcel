import { describe, expect, it } from 'bun:test';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { createPlan } from './plan.ts';

// `collect` asks one time more for a source that a set-up did not get, and then never again. Its row has the last line of the sync
// tool. The plan is for the owner: it says in plain words what is wrong and what he can do.
const [WORKSPACE, HOME, NOW] = ['work', 'work/.marcel', '2026-12-09T08:00:00.000Z'];
const [COLLECT, TEXT] = [`${HOME}/collect.json`, `${HOME}/plan-text.json`];

const sourcesIn = async (source: string, reason: string): Promise<string | undefined> => {
  const collected = { ok: true, startedAt: NOW, endedAt: NOW, agentPlugins: [], sources: [{ source, status: 'failed', seconds: 1, reason }] };
  const files = createFilesFake({ folders: { [WORKSPACE]: [] }, texts: { [COLLECT]: JSON.stringify(collected), [TEXT]: '{}' } });
  const places = { workspace: WORKSPACE, home: HOME, store: `${HOME}/store`, version: '0.1.0', computerZone: 'Europe/Paris' };
  const plan = createPlan({ files, reader: createStoreFake({ indexes: {} }), clock: createClockFake(NOW, 0), logger: createLoggerFake(), ...places });
  const made = await plan(COLLECT, TEXT);
  if (!made.ok) throw new Error(made.error.message);
  return (files.written[made.value.file] ?? '').split('\n').find((line) => line.startsWith('- Sources: '));
};

const GARDN = 'the first copy of Gardn';
const reasonOf = async (reason: string): Promise<string | undefined> => {
  const line = await sourcesIn(GARDN, reason);
  return line?.replace(`- Sources: ${GARDN} failed `, '');
};

describe('the plan on a source that the last try did not bring', () => {
  it('a wrong name: the owner reads that it was not found and what to do, and no text of the sync tool', async () => {
    const said = 'exit code 1: failed at findTeam: no team you belong to is Gardn. To choose from a list of the names, run ask-marcel-office-sync with no source flag.';
    expect(await reasonOf(said)).toBe('(Ask Marcel did not find it. Look at the name, then ask for it again.)');
    expect(await reasonOf('failed at findTeam: no team you belong to is Gardn')).toBe('(Ask Marcel did not find it. Look at the name, then ask for it again.)');
    expect(await reasonOf('exit code 12: no team you belong to is Gardn')).toBe('(Ask Marcel did not find it. Look at the name, then ask for it again.)');
    expect(await reasonOf('exit code 1: failed at findChat: Gardn names 3 chats, give more of the name or the id')).toBe(
      '(More than one chat has this name. Give more of the name, then ask for it again.)'
    );
  });

  it('another cause: the plan does not say that Ask Marcel tries again by itself, because it does not', async () => {
    expect(await reasonOf('exit code 1: failed at listChannels: transient: fetch failed')).toBe('(there was no network. Ask for it again.)');
    expect(await reasonOf('exit code 1: failed at listChannels: HTTP 429 throttled')).toBe('(Microsoft is busy. Ask for it again.)');
    expect(await reasonOf('exit code 1: failed at listChannels: accessDenied')).toBe('(Microsoft refused the access. Ask its owner to give you access. Then ask for it again.)');
  });

  it('a cause that nobody knows: the plan says only that the copy did not work', async () => {
    expect(await reasonOf('no end after 240 minutes')).toBe('(Ask Marcel could not copy it. Ask for it again.)');
    expect(await reasonOf('exit code 1: failed at listChannels: something new')).toBe('(Ask Marcel could not copy it. Ask for it again.)');
  });

  it('every other source keeps its reason as it is, also one that only has these words inside its name', async () => {
    expect(await sourcesIn('tickets', 'exit code 1: no team you belong to is that')).toBe('- Sources: tickets failed (exit code 1: no team you belong to is that)');
    expect(await sourcesIn(`x ${GARDN}`, 'exit code 1')).toBe(`- Sources: x ${GARDN} failed (exit code 1)`);
  });
});
