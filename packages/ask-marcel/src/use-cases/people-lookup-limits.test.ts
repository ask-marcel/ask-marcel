import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import { createClockFake } from '../test-helpers/clock-fake.ts';
import { ALONE, askedIn, data, lineOf, LOOKUPS, MANAGER_LINE, NO_SIGN_IN, OWNER_LINE, refused, REPORTS_LINE, runWith, SLOW, user } from '../test-helpers/directory-world.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { Named } from '../test-helpers/mail-lines.ts';
import { INDEX, mail, NOW, OWNER, peopleIn, STORE } from '../test-helpers/mail-lines.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { FILE, HOME } from '../test-helpers/table-world.ts';
import { createPeople } from './people.ts';

const colleague = (at: number): Named => [`Person ${at}`, `p${String(at).padStart(2, '0')}@contoso.example`];
const mailsTo = (count: number): string => Array.from({ length: count }, (_, at) => mail({ from: OWNER, to: [colleague(at)] })).join('\n');
const world = (count: number, seed: FilesFakeSeed = {}): FilesFake => createFilesFake({ texts: { [INDEX]: mailsTo(count) }, ...seed });
const everybody = (answer = data(user('x', 'Some Body'))): Parameters<typeof runWith>[1] =>
  Object.fromEntries(Array.from({ length: 60 }, (_, at) => [lineOf(colleague(at)[1]), answer]));

describe('how many persons are looked up', () => {
  it('never more than 40 look-ups on one day, the 3 for the owner with them; the next day goes on', async () => {
    const files = world(50);
    const first = await runWith(files, everybody());
    expect(first.processes.started.filter(({ command }) => !['list-rooms', 'list-groups'].includes(command[1] ?? ''))).toHaveLength(40);
    const second = await runWith(files, everybody());
    expect(second.processes.started.map(({ command }) => command[1])).toEqual(['list-groups']);
    const next = await runWith(files, everybody(), '2026-12-18T08:00:00Z');

    expect(next.asked).toHaveLength(13);
    expect(next.asked.filter((address) => first.asked.includes(address))).toEqual([]);
  });

  it('after a week, a seventh of the list on each day', async () => {
    const files = world(14);
    await runWith(files, everybody());

    expect(await askedIn(files, everybody(), '2026-12-23T08:00:00Z')).toEqual([]);
    const eighth = await runWith(files, everybody(), '2026-12-24T08:00:00Z');
    const ninth = await runWith(files, everybody(), '2026-12-25T08:00:00Z');
    expect([eighth.asked.length, ninth.asked.length]).toEqual([2, 2]);
    expect(new Set([...eighth.asked, ...ninth.asked]).size).toBe(4);
  });

  it('the person of the oldest look-up is first', async () => {
    const files = world(3);
    await runWith(files, everybody());
    await files.writeText(
      LOOKUPS,
      JSON.stringify({ version: 1, ownerDay: '2026-12-17', looked: { [colleague(0)[1]]: '2026-12-09', [colleague(1)[1]]: '2026-12-01', [colleague(2)[1]]: '2026-12-05' } })
    );

    expect(await askedIn(files, everybody())).toEqual([colleague(1)[1]]);
  });

  it('with room for less than the 3 look-ups of the owner, it does not begin them', async () => {
    const files = world(5);
    await files.writeText(LOOKUPS, JSON.stringify({ version: 1, day: '2026-12-17', count: 38 }));
    const { processes, asked } = await runWith(files, everybody());

    expect(asked).toHaveLength(2);
    expect(processes.started.map(({ command }) => command[1])).toEqual(['list-rooms', 'list-groups', 'get-user', 'get-user']);
  });

  it.each([['no JSON'], ['{"version":2,"count":40,"day":"2026-12-17"}'], ['{"version":1,"count":"40","day":"2026-12-17","looked":{"1":7},"close":"x"}']])(
    'a file of look-ups that is not in order costs only new look-ups: %s',
    async (text) => {
      const files = world(1);
      await files.writeText(LOOKUPS, text);

      expect(await askedIn(files, everybody())).toHaveLength(1);
    }
  );
});

describe('a look-up that fails', () => {
  it('with no sign-in nothing more is looked up, and the list is written', async () => {
    const files = world(5);
    const { processes, result } = await runWith(files, { [OWNER_LINE]: NO_SIGN_IN });

    expect(processes.started).toHaveLength(1);
    expect(result).toMatchObject({ ok: true, value: { people: 5, added: 5, lookedUp: 0, stopped: 'The token helper gave no token' } });
    expect(await askedIn(files, everybody())).toHaveLength(5);
  });

  it('when the sign-in ends in the middle, it stops there', async () => {
    const { asked, result } = await runWith(world(5), { ...everybody(), [lineOf(colleague(1)[1])]: NO_SIGN_IN });

    expect(asked).toHaveLength(2);
    expect(result).toMatchObject({ value: { lookedUp: 2, stopped: 'The token helper gave no token' } });
  });

  it('a manager that cannot be read does not stop the others, keeps what was known, and is asked again the next day', async () => {
    const files = world(1);
    const manager = data(user('m', 'Morgan Lead', { mail: 'morgan@contoso.example' }));
    await runWith(files, { ...everybody(), [MANAGER_LINE]: manager });
    const failed = { ...everybody(), [MANAGER_LINE]: refused('Access denied', 'Forbidden') };
    const week = await runWith(files, failed, '2026-12-24T08:00:00Z');

    expect(week.asked).toHaveLength(1);
    expect(peopleIn(files)).toContain('morgan@contoso.example');
    const nextDay = await runWith(files, failed, '2026-12-25T08:00:00Z');
    expect(nextDay.processes.started[0]?.command).toContain('get-current-user');
  });

  it('a table that is not sure costs no look-up', async () => {
    const files = world(1);
    await files.writeText(FILE, '| Name |\n|---|\n');
    const { processes, result } = await runWith(files, everybody());

    expect(result).toMatchObject({ ok: false, error: { cause: 'unsure-table' } });
    expect(processes.started).toHaveLength(0);
  });

  it('three failures one after the other stop the look-ups, two do not', async () => {
    const slow = Object.fromEntries([0, 1, 3].map((at) => [lineOf(colleague(at)[1]), SLOW]));
    const two = await runWith(world(5), { ...everybody(), ...slow });
    expect(two.asked).toHaveLength(5);
    expect(two.result).toMatchObject({ value: { stopped: null } });

    const three = await runWith(world(5), everybody(SLOW));
    expect(three.asked).toHaveLength(3);
    expect(three.result).toMatchObject({ value: { people: 5, stopped: 'no answer after 15 seconds' } });
  });

  it('persons that failed come after the new ones, so they stop nobody', async () => {
    const files = world(5);
    const first = await runWith(files, everybody(SLOW));
    const second = await runWith(files, everybody(), '2026-12-18T08:00:00Z');

    expect(second.asked.slice(0, 2).some((address) => first.asked.includes(address))).toBe(false);
    expect(first.asked).toContain(second.asked[2] ?? '');
  });

  it('a person that failed is not asked again on the same day', async () => {
    const files = world(1);
    expect(await askedIn(files, everybody(SLOW))).toHaveLength(1);
    expect(await askedIn(files, everybody(SLOW))).toEqual([]);
    expect(await askedIn(files, everybody(SLOW), '2026-12-18T08:00:00Z')).toHaveLength(1);
  });

  it('an answer that is no JSON is a failure, and nobody leaves the list', async () => {
    const { result } = await runWith(world(3), everybody(ok({ exitCode: 1, output: 'crash' })));

    expect(result).toMatchObject({ value: { people: 3, noPerson: 0, stopped: 'no answer that can be read' } });
  });

  it('after 50 seconds it stops, and keeps what it found', async () => {
    const files = world(5);
    const processes = createProcessesFake({ ...ALONE, ...everybody() });
    const people = createPeople({ files, processes, clock: createClockFake(NOW, 5), logger: createLoggerFake(), home: HOME, workspace: '/work', storeFolder: STORE });

    expect(await people.refresh()).toMatchObject({ value: { lookedUp: 2, stopped: 'the time for the look-ups of this run is over' } });
    expect((files.written[FILE] ?? '').split('Microsoft 365')).toHaveLength(3);
  });
});

describe('the file of the look-ups', () => {
  it('that cannot be written is an error', async () => {
    const { result } = await runWith(world(1, { failWriteAt: [LOOKUPS] }), everybody());

    expect(result).toEqual({ ok: false, error: { step: 'people', cause: 'write-failed', message: `cannot write ${LOOKUPS}` } });
  });

  it('forgets an address that was nobody more than 90 days ago', async () => {
    const files = world(1);
    await files.writeText(LOOKUPS, JSON.stringify({ version: 1, nobody: { 'old@contoso.example': '2026-09-18', 'new@contoso.example': '2026-09-19' } }));
    await runWith(files, everybody());

    expect(JSON.parse(files.written[LOOKUPS] ?? '')).toMatchObject({ nobody: { 'new@contoso.example': '2026-09-19' } });
    expect(files.written[LOOKUPS]).not.toContain('old@contoso.example');
  });

  it('has the count before each look-up starts, so a stopped run does not begin the count again', async () => {
    const files = world(50);
    const stop = createProcessesFake({ ...ALONE, ...everybody() });
    const processes = {
      ...stop,
      run: async (...call: Parameters<typeof stop.run>): ReturnType<typeof stop.run> => {
        if (stop.started.length === 32) throw new Error('stopped');
        return stop.run(...call);
      },
    };
    const people = createPeople({ files, processes, clock: createClockFake(NOW, 0), logger: createLoggerFake(), home: HOME, workspace: '/work', storeFolder: STORE });
    await expect(people.refresh()).rejects.toThrow('stopped');
    const again = await runWith(files, everybody());

    expect(again.processes.started).toHaveLength(11);
    expect(again.result).toMatchObject({ value: { people: 50, lookedUp: 9 } });
    const next = await runWith(files, everybody(), '2026-12-18T08:00:00Z');

    expect(next.asked).toHaveLength(40);
    expect(new Set([...again.asked, ...next.asked]).size).toBe(49);
  });

  it('a look-up that cannot be counted is not made', async () => {
    const { processes } = await runWith(world(1, { failWriteAt: [LOOKUPS] }), everybody());

    expect(processes.started).toHaveLength(0);
  });

  it('names no person who left the list', async () => {
    const files = world(2);
    await runWith(files, { ...everybody(), [REPORTS_LINE]: data({ value: [user('r', 'Rae', { mail: 'rae@contoso.example' })] }) });
    await runWith(files, everybody(), '2027-06-01T08:00:00Z');

    expect(JSON.parse(files.written[LOOKUPS] ?? '')).toMatchObject({ looked: {}, nobody: {}, close: [] });
  });
});
