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

  it('each cause that the program knows has an end that fits: what to do, then to ask again, and no word of a later run', async () => {
    const list = '/store/.chosen-sources.json';
    const said: ReadonlyArray<readonly [string, string]> = [
      ['write-failed: EBUSY: locked', 'Ask Marcel could not write to your disk. Close the programs that use your copy, then ask for it again.'],
      ['write-failed: ENOSPC: no space', 'your disk is full. Make some space. Then ask for it again.'],
      ['the state of Gardn is damaged. A run that is no dry run reads all again', 'the record of its copy was damaged. Ask for it again.'],
      ['permanent: itemNotFound', 'Microsoft does not find it any more. It was perhaps moved or deleted. Look where it is now, then ask for it again.'],
      ['no channel chosen for Gardn', 'no part of it is chosen for the copy. Ask for it again and say which parts.'],
      ['You have not chosen the channels of Gardn', 'no part of it is chosen for the copy. Ask for it again and say which parts.'],
      ['another list has the folder Gardn', 'another one has the same name. Give one of them a new name. Then ask for it again.'],
      ['no record of the team', 'Ask Marcel could not copy it. Ask for it again.'],
      [
        'this computer does not know the time zone Mars',
        'this computer does not know the time zone of your chats. Update Ask Marcel, or use the computer that made the copy. Then ask for it again.',
      ],
      ['run install-browser', 'Ask Marcel has no browser that it can open to sign in. Start a run with Ask Marcel to repair it. Then ask for it again.'],
      ['not signed in', 'your sign-in to Microsoft ended. Sign in again. Then ask for it again.'],
      ['no answer in 60 s', 'Microsoft did not answer. Ask for it again.'],
      ['Gardn is a part of one name, give the whole name or the id: Gardner', 'Ask Marcel needs the whole name of this chat. Give it, then ask for it again.'],
      ['no chat in the list that Teams gave is named Gardn', 'Teams did not give the whole list of your chats, and this one is not in it. Look at the name. Ask for it again.'],
      ['Gardn is in your copy: the first copy was interrupted', 'its first copy stopped before it was complete. Ask for it again.'],
      [`${list} cannot be read (EBUSY). Another program can have it open`, 'Ask Marcel could not read the copy on your disk. Close the programs that use it. Ask for it again.'],
      [
        '/store/Teams/Gardn holds the files of another source with the name Gardn',
        'your copy has a folder with this name, and it is not known to be its own. Move that folder out of the copy, then ask for it again.',
      ],
      [
        'the state is damaged and does not say any more what it is the record of',
        'the record of its copy is damaged, so nothing new comes in. Ask for it again. If it has a new name in Microsoft 365, use that name.',
      ],
      [
        `${list} is damaged (no JSON). Nothing was copied, so`,
        'the list of your chosen sources is damaged, so nothing was copied. Put an earlier version of the file .chosen-sources.json back. If you have none, delete the file and choose your sources again.',
      ],
      [
        `${list} cannot be read. A newer version of ask-marcel-office-sync wrote it.`,
        'a newer version of Ask Marcel wrote the list of your chosen sources, so nothing was copied. Update Ask Marcel, then run it again.',
      ],
    ];
    for (const [cause, words] of said) expect([cause, await reasonOf(`exit code 1: failed at sync: ${cause}`)]).toEqual([cause, `(${words})`]);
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
