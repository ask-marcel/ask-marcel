import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import { ALONE, data, lineOf, LOOKUPS, NO_SIGN_IN, NOBODY, refused, runWith, SLOW, user } from '../test-helpers/directory-world.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import type { Named } from '../test-helpers/mail-lines.ts';
import { INDEX, mail, NOW, OWNER, peopleIn, STORE } from '../test-helpers/mail-lines.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { FILE, HOME, textIn } from '../test-helpers/table-world.ts';
import { createPeople } from './people.ts';

// A long list, as in a company of some size: the look-ups of the persons take days. The room, the group and the shared mailbox
// are the last ones of the list, so their own look-ups come last.
const ROOM: Named = ['Lagoon', 'lagoon@contoso.example'];
const GROUP: Named = ['Import', 'import@contoso.example'];
const SHARED: Named = ['Desk Team', 'deskteam@contoso.example'];
const LAST = [ROOM, GROUP, SHARED];
const person = (at: number): Named => [`Person ${at}`, `p${String(at).padStart(3, '0')}@contoso.example`];
const crowd = (count: number): ReadonlyArray<Named> => Array.from({ length: count }, (_, at) => person(at));
const worldOf = (persons: number, texts: Readonly<Record<string, string>> = {}, seed: FilesFakeSeed = {}): FilesFake =>
  createFilesFake({
    ...seed,
    texts: {
      [INDEX]: [...crowd(persons).map((one) => mail({ day: '2026-12-16', from: OWNER, to: [one] })), mail({ day: '2026-12-01', from: OWNER, to: LAST })].join('\n'),
      ...texts,
    },
  });

const ROOMS = 'ask-marcel-office-read list-rooms --top=100 --output=json';
const page = (value: ReadonlyArray<unknown>, nextLink?: string): ReturnType<typeof data> =>
  ok({ exitCode: 0, output: JSON.stringify({ ok: true, data: { value }, ...(nextLink !== undefined && { nextLink }) }) });
const REFUSED = refused('Access is denied', 'ErrorAccessDenied');
const PERSONS = {
  ...ALONE,
  ...Object.fromEntries(crowd(160).map(([name, address]) => [lineOf(address), data(user(address, name, { jobTitle: 'Clerk' }))])),
  [lineOf(ROOM[1])]: data(user('r', ROOM[0])),
  [lineOf(SHARED[1])]: data(user('s', SHARED[0])),
  [lineOf(GROUP[1])]: NOBODY,
  [ROOMS]: page([{ emailAddress: ROOM[1] }]),
};

type Run = { readonly isOk: boolean; readonly names: ReadonlyArray<string>; readonly filters: ReadonlyArray<string>; readonly asked: ReadonlyArray<string> };
// `list-groups` answers each question that has the group in it. `answers` can be another Microsoft 365.
const run = async (files: FilesFake, now = NOW, answers: Parameters<typeof runWith>[1] = PERSONS, seconds = 0): Promise<Run> => {
  const processes = createProcessesFake({ ...answers });
  const answer: typeof processes.run = async (command, options) => {
    const given = await processes.run(command, options);
    if (command[1] !== 'list-groups') return given;
    const isThere = (command[2] ?? '').includes(GROUP[1]);
    return answers['list-groups'] ?? page(isThere ? [{ id: 'g', mail: GROUP[1] }] : []);
  };
  const clock = { now: (): Date => new Date(new Date(now).getTime() + processes.started.length * seconds * 1000) };
  const result = await createPeople({
    files,
    processes: { ...processes, run: answer },
    clock,
    logger: createLoggerFake(),
    home: HOME,
    workspace: '/work',
    storeFolder: STORE,
  }).refresh();
  const commands = processes.started.map(({ command }) => command);
  const partsOf = (start: string): ReadonlyArray<string> => commands.flatMap((command) => command.filter((part) => part.startsWith(start)).map((part) => part.slice(start.length)));
  return { isOk: result.ok, names: commands.map((command) => command[1] ?? ''), filters: partsOf('--filter='), asked: partsOf('--user-id=') };
};
const NEXT_DAY = '2026-12-18T08:00:00Z';
const bookIn = (files: FilesFake): Readonly<Record<string, unknown>> => JSON.parse(textIn(files, LOOKUPS));

describe('a long list with a room and a group at its end', () => {
  it('loses both at the very first run, and keeps the shared mailbox', async () => {
    const files = worldOf(120);
    const { isOk, names, asked } = await run(files);

    expect(isOk).toBe(true);
    expect(peopleIn(files)).toHaveLength(121);
    expect(peopleIn(files)).not.toContain(ROOM[1]);
    expect(peopleIn(files)).not.toContain(GROUP[1]);
    expect(peopleIn(files)).toContain(SHARED[1]);
    expect(names.slice(0, 5)).toEqual(['get-current-user', 'get-my-manager', 'list-my-direct-reports', 'list-rooms', 'list-groups']);
    expect(asked).toHaveLength(37);
    expect(names).toHaveLength(3 + 1 + 9 + 37);
  });

  it('loses both on a day whose 40 are used, with 150 lines and a file of the version before', async () => {
    const files = worldOf(147, { [LOOKUPS]: JSON.stringify({ version: 1, day: '2026-12-17', count: 40, looked: { [person(0)[1]]: '2026-12-17' }, ownerDay: '2026-12-17' }) });
    const { names, filters } = await run(files);

    expect(peopleIn(files)).toHaveLength(148);
    expect(peopleIn(files)).not.toContain(ROOM[1]);
    expect(peopleIn(files)).not.toContain(GROUP[1]);
    expect(names).toEqual(['list-rooms', ...Array.from({ length: 15 }, () => 'list-groups')]);
    expect(filters.join(' ')).not.toContain(ROOM[1]);
    expect(filters.join(' ')).not.toContain(person(0)[1]);
    expect(bookIn(files)).toMatchObject({ day: '2026-12-17', count: 40, roomsCount: 1, groupsCount: 15 });
  });

  it('costs no look-up for the room and the group, and asks the rooms again only while a line is new or in doubt', async () => {
    const files = worldOf(50);
    const [first, second] = [await run(files), await run(files, NEXT_DAY)];
    expect([first.asked.length, second.asked.length]).toEqual([37, 14]);
    expect([...first.asked, ...second.asked]).not.toContain(ROOM[1]);
    expect([...first.asked, ...second.asked]).not.toContain(GROUP[1]);
    expect(second.names.filter((name) => name.startsWith('list-'))).toEqual(['list-rooms']);
  });

  it('loses the room when the persons fail, and when the time ends before their look-ups', async () => {
    const slow = worldOf(5);
    await run(slow, NOW, { ...PERSONS, ...Object.fromEntries(crowd(5).map(([, address]) => [lineOf(address), SLOW])) });
    // Groups wait here too, but the 50 seconds are over after the rooms.
    const late = worldOf(60);
    const { names } = await run(late, NOW, PERSONS, 13);

    expect(peopleIn(slow)).not.toContain(ROOM[1]);
    expect(names).toEqual(['get-current-user', 'get-my-manager', 'list-my-direct-reports', 'list-rooms']);
    expect(peopleIn(late)).not.toContain(ROOM[1]);
  });
});

describe('the places of the day', () => {
  it('for the rooms are 20, and for the groups 15, also with more runs on the day', async () => {
    const next = 'https://graph.example/places';
    const files = worldOf(5, { [LOOKUPS]: JSON.stringify({ version: 1, day: '2026-12-17', count: 40, roomsCount: 18, groupsCount: 14, ownerDay: '2026-12-17' }) });
    const answers = { ...PERSONS, [ROOMS]: page([], next), [`ask-marcel-office-read next-page --url=${next} --output=json`]: page([{ emailAddress: ROOM[1] }], next) };
    const first = await run(files, NOW, answers);
    expect(first.names).toEqual(['list-rooms', 'next-page', 'list-groups']);
    expect(peopleIn(files)).not.toContain(ROOM[1]);
    const [second, tomorrow] = [await run(files, NOW, answers), await run(files, NEXT_DAY, answers)];

    expect(second.names).toEqual([]);
    expect(tomorrow.asked).toHaveLength(6);
  });

  it('end at 15 for the groups, also when more addresses wait', async () => {
    const files = worldOf(20, { [LOOKUPS]: JSON.stringify({ version: 1, day: '2026-12-17', count: 40, groupsCount: 14, ownerDay: '2026-12-17' }) });
    const { filters } = await run(files);

    expect(filters).toHaveLength(1);
    expect(filters.join(' ')).toContain(person(9)[1]);
    expect(filters.join(' ')).not.toContain(person(10)[1]);
    expect(bookIn(files)).toMatchObject({ groupsCount: 15 });
  });

  it('are those of the new day in a run over midnight, and no more than that', async () => {
    const next = 'https://graph.example/places';
    const files = worldOf(1, { [LOOKUPS]: JSON.stringify({ version: 1, day: '2026-12-17', count: 40, ownerDay: '2026-12-17' }) });
    const answers = { ...PERSONS, [ROOMS]: page([], next), [`ask-marcel-office-read next-page --url=${next} --output=json`]: page([], next) };
    const { names } = await run(files, '2026-12-17T23:59:50Z', answers, 1);

    expect(names.filter((name) => ['list-rooms', 'next-page'].includes(name))).toHaveLength(10 + 20);
    expect(bookIn(files)).toMatchObject({ day: '2026-12-18', roomsCount: 20 });
  });

  it('stay counted when the table cannot be written, and nothing that was found is kept', async () => {
    const seen = JSON.stringify({ version: 1, day: '2026-12-17', count: 1, ownerDay: '2026-12-17' });
    // The table is written with the new persons, and not a second time with what Microsoft 365 says.
    const files = worldOf(1, { [LOOKUPS]: seen }, { failWriteAfter: { [FILE]: 1 } });
    const { isOk } = await run(files);

    expect(isOk).toBe(false);
    expect(peopleIn(files)).toContain(ROOM[1]);
    expect(bookIn(files)).toMatchObject({ day: '2026-12-17', count: 4, roomsCount: 1, groupsCount: 1, rooms: [], roomsDay: '', looked: {} });
  });

  it('that are used for the rooms leave the rooms for the next day', async () => {
    const files = worldOf(1, { [LOOKUPS]: JSON.stringify({ version: 1, day: '2026-12-17', count: 40, roomsCount: 20, ownerDay: '2026-12-17' }) });
    await run(files);
    expect(peopleIn(files)).toContain(ROOM[1]);
    expect(bookIn(files)).toMatchObject({ roomsDay: '' });
    await run(files, NEXT_DAY);

    expect(peopleIn(files)).not.toContain(ROOM[1]);
  });
});

describe('a question on rooms or groups that fails', () => {
  it('stops no person; the next run asks the groups for the other addresses', async () => {
    const files = worldOf(60);
    const no = { ...PERSONS, [ROOMS]: REFUSED, 'list-groups': REFUSED };
    const first = await run(files, NOW, no);
    expect(first.asked).toHaveLength(37);
    expect(first.filters).toHaveLength(1);
    const second = await run(files, NOW, no);

    expect(second.filters).toHaveLength(1);
    expect(second.filters).not.toEqual(first.filters);
    expect(peopleIn(files)).toHaveLength(63);
  });

  it('with no sign-in asks again on the same day', async () => {
    const files = worldOf(1, { [LOOKUPS]: JSON.stringify({ version: 1, ownerDay: '2026-12-17' }) });
    await run(files, NOW, { ...PERSONS, [ROOMS]: NO_SIGN_IN, [lineOf(person(0)[1])]: NO_SIGN_IN });
    expect(peopleIn(files)).toContain(ROOM[1]);
    await run(files);

    expect(peopleIn(files)).not.toContain(ROOM[1]);
  });
});
