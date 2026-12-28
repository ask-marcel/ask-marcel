import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import { data, lineOf, LOOKUPS, MANAGER_LINE, NOBODY, runWith, user } from '../test-helpers/directory-world.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { Named } from '../test-helpers/mail-lines.ts';
import { INDEX, KIM, mail, NOW, OWNER, peopleIn, STORE } from '../test-helpers/mail-lines.ts';
import { listWith, ROBIN } from '../test-helpers/people-ops-world.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { FILE, HOME, textIn } from '../test-helpers/table-world.ts';
import { createPeople } from './people.ts';

// The limits of the rules on rooms, groups and lines in doubt.
const ROOM: Named = ['Springfield', 'springfield@contoso.example'];
const ROOMS = 'ask-marcel-office-read list-rooms --top=100 --output=json';
const answer = (value: unknown): ReturnType<typeof data> => ok({ exitCode: 0, output: JSON.stringify(value) });
const emptyProfile = ([name, address]: Named): Parameters<typeof runWith>[1] => ({ [lineOf(address)]: data(user(address, name)) });
const room = { emailAddress: ROOM[1] };

describe('the answer on the rooms', () => {
  it.each([
    ['a list in an answer that is not ok', { ok: false, data: { value: [room] } }],
    ['an address that is no text', { ok: true, data: { value: [{ emailAddress: 7 }, { mail: ['x'] }, null] } }],
    ['no list', { ok: true, data: { value: 'x' } }],
  ])('%s takes nobody out', async (_what, value) => {
    const files = createFilesFake({ texts: { [INDEX]: mail({ from: OWNER, to: [ROOM] }) } });

    expect(await runWith(files, { ...emptyProfile(ROOM), [ROOMS]: answer(value) })).toMatchObject({ result: { ok: true } });
    expect(peopleIn(files)).toEqual([ROOM[1]]);
  });

  it('keeps the rooms of the first page when the 40 of the day are over before the second one', async () => {
    const files = createFilesFake({
      texts: { [INDEX]: mail({ from: OWNER, to: [ROOM] }), [LOOKUPS]: JSON.stringify({ version: 1, day: '2026-12-17', count: 38, ownerDay: '2026-12-17' }) },
    });
    const { processes } = await runWith(files, { ...emptyProfile(ROOM), [ROOMS]: answer({ ok: true, data: { value: [room] }, nextLink: 'https://graph.example/next' }) });

    expect(processes.started).toHaveLength(2);
    expect(peopleIn(files)).toEqual([]);
    expect(JSON.parse(textIn(files, LOOKUPS))).toMatchObject({ rooms: [ROOM[1]], roomsDay: '2026-12-17' });
  });
});

describe('a line in doubt', () => {
  it('is none with a manager and no title', async () => {
    const files = createFilesFake({ texts: { [INDEX]: mail({ from: OWNER, to: [KIM] }) } });
    const { processes } = await runWith(files, { [lineOf(KIM[1])]: data(user('k', 'Kim Sample', { manager: { displayName: 'Jo Lead' } })) });

    expect(processes.started.map(({ command }) => command[1])).not.toContain('list-rooms');
  });

  it('is none when one of two addresses is the manager of the owner, and that line is always first in a full list', async () => {
    const { files, input } = await listWith({ key: '<m1>', from: ROBIN, text: 'Hello' });
    const other = 'kim.old@contoso.example';
    await input({ op: 'join', address: other, to: KIM[1], owner: true });
    const crowd = Array.from({ length: 160 }, (_, at) => mail({ day: '2026-12-16', from: OWNER, to: [[`Person ${at}`, `p${at}@northwind.example`]] }));
    await files.writeText(INDEX, [mail({ from: OWNER, to: [KIM] }), ...crowd].join('\n'));
    const answers = { [MANAGER_LINE]: data(user('k', 'Kim Sample', { mail: KIM[1] })), [lineOf(other)]: NOBODY, [lineOf(KIM[1])]: data(user('k', 'Kim Sample')) };
    // One address of a line on each day: first the one that Microsoft 365 does not know.
    await runWith(files, answers, '2026-12-24T08:00:00Z');
    const { asked, processes } = await runWith(files, answers, '2026-12-25T08:00:00Z');

    expect(asked).toEqual([KIM[1]]);
    expect(textIn(files, FILE)).toContain(other);
    expect(processes.started.map(({ command }) => command[1])).not.toContain('list-rooms');
  });
});

describe('the questions to Microsoft 365', () => {
  it.each([
    [25, 3],
    [26, 2],
  ])('go on at 50 seconds, and not after that: %i seconds for each one', async (seconds, count) => {
    const people = Array.from({ length: 5 }, (_, at) => mail({ from: OWNER, to: [[`Person ${at}`, `p${at}@contoso.example`]] })).join('\n');
    const files = createFilesFake({ texts: { [INDEX]: people, [LOOKUPS]: JSON.stringify({ version: 1, ownerDay: '2026-12-17' }) } });
    const processes = createProcessesFake();
    const clock = { now: (): Date => new Date(new Date(NOW).getTime() + processes.started.length * seconds * 1000) };
    // Each answer is a person, so that no failure stops the look-ups.
    const run: typeof processes.run = async (command, options) => {
      await processes.run(command, options);
      return data(user('x', 'Some Body', { jobTitle: 'Buyer' }));
    };
    await createPeople({ files, processes: { ...processes, run }, clock, logger: createLoggerFake(), home: HOME, workspace: '/work', storeFolder: STORE }).refresh();

    expect(processes.started).toHaveLength(count);
  });
});
