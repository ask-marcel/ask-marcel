import { describe, expect, it } from 'bun:test';
import { ok } from '../domain/result.ts';
import { data, lineOf, LOOKUPS, NO_SIGN_IN, NOBODY, OWNER_LINE, refused, runWith, user } from '../test-helpers/directory-world.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { Named } from '../test-helpers/mail-lines.ts';
import { INDEX, KIM, mail, OWNER, peopleIn } from '../test-helpers/mail-lines.ts';
import { listWith, ROBIN } from '../test-helpers/people-ops-world.ts';
import { FILE, textIn } from '../test-helpers/table-world.ts';

// Invented addresses of each kind. The room is named like a town, so its name does not show what it is.
const ROOM: Named = ['Springfield', 'springfield@contoso.example'];
const SHARED: Named = ['Import Desk', 'import@contoso.example'];
const TEAM: Named = ['Garden Crew', 'garden@contoso.example'];
const QUIET: Named = ['Robin Quiet', 'quiet@contoso.example'];
const ALL = [ROOM, SHARED, TEAM, QUIET, KIM];

const ROOMS = 'ask-marcel-office-read list-rooms --top=100 --output=json';
const pageLine = (url: string): string => `ask-marcel-office-read next-page --url=${url} --output=json`;
const groupsLine = (address: string): string => `ask-marcel-office-read list-groups --filter=mail eq '${address}' --select=id,mail --output=json`;
const room = (address: string): unknown => ({ id: 'r', displayName: 'Springfield', emailAddress: address });
const page = (rooms: ReadonlyArray<unknown>, nextLink?: string): ReturnType<typeof data> =>
  ok({ exitCode: 0, output: JSON.stringify({ ok: true, data: { value: rooms }, ...(nextLink !== undefined && { nextLink }) }) });
const REFUSED = refused('Access is denied', 'ErrorAccessDenied');

// Microsoft 365: only Kim has a title. It does not know the team, and it says nothing more on the others.
const DIRECTORY = {
  ...Object.fromEntries([ROOM, SHARED, QUIET].map(([name, address]) => [lineOf(address), data(user(address, name, { mail: address }))])),
  [lineOf(TEAM[1])]: NOBODY,
  [lineOf(KIM[1])]: data(user('k', 'Kim Sample', { jobTitle: 'Buyer', manager: { displayName: 'Jo Lead' } })),
};
const WITH_ROOMS = { ...DIRECTORY, [ROOMS]: page([room('Springfield@Contoso.example')]), [groupsLine(TEAM[1])]: page([{ id: 'g', mail: 'Garden@contoso.example' }]) };
const MAILS = [mail({ from: OWNER, to: ALL }), mail({ from: TEAM, to: [OWNER] }), mail({ day: '2026-12-11', from: OWNER, to: [ROOM, SHARED] })].join('\n');
const world = (texts: Readonly<Record<string, string>> = {}): FilesFake => createFilesFake({ texts: { [INDEX]: MAILS, ...texts } });
const day = (at: number): string => `2026-12-${at}T08:00:00Z`;
const callsOf = async (files: FilesFake, answers: Parameters<typeof runWith>[1], now?: string): Promise<ReadonlyArray<string>> => {
  const { processes } = await runWith(files, answers, now);
  return processes.started.map(({ command }) => command[1] ?? '').filter((name) => ['list-rooms', 'list-groups', 'next-page'].includes(name));
};

describe('an address that is no person', () => {
  it('a room and a group leave at once, also when they write mails; the others in doubt are at the end', async () => {
    const files = world();
    const { result } = await runWith(files, WITH_ROOMS);

    expect(peopleIn(files)).toEqual([KIM[1], SHARED[1], QUIET[1]]);
    expect(result).toMatchObject({ value: { people: 3, noPerson: 2, stopped: null } });
  });

  it('does not come back, and costs no look-up any more', async () => {
    const files = world();
    await runWith(files, WITH_ROOMS);
    const { asked } = await runWith(files, WITH_ROOMS, day(18));

    expect(asked).toEqual([]);
    expect(peopleIn(files)).toEqual([KIM[1], SHARED[1], QUIET[1]]);
  });

  it('that was on the list before this version leaves at the next run, with no new look-up', async () => {
    const files = world();
    await runWith(files, DIRECTORY);
    expect(peopleIn(files)).toEqual([KIM[1], ROOM[1], SHARED[1], TEAM[1], QUIET[1]]);
    const { looked, doubt, version } = JSON.parse(textIn(files, LOOKUPS));
    await files.writeText(LOOKUPS, JSON.stringify({ version, looked, doubt, ownerDay: '2026-12-17' }));
    const { asked } = await runWith(files, WITH_ROOMS);

    expect(asked).toEqual([]);
    expect(peopleIn(files)).toEqual([KIM[1], SHARED[1], QUIET[1]]);
  });

  it('stays when the owner wrote in its line', async () => {
    const files = world();
    await runWith(files, DIRECTORY);
    await files.writeText(FILE, textIn(files, FILE).replace('springfield@contoso.example |  |', 'springfield@contoso.example |  | our room'));
    await runWith(files, WITH_ROOMS, day(18));

    expect(peopleIn(files)).toContain(ROOM[1]);
    expect(textIn(files, FILE)).toContain('our room');
  });

  it('is found on a later page of the rooms too', async () => {
    const files = world();
    const next = 'https://graph.example/places?$skip=100&$top=100';
    await runWith(files, { ...WITH_ROOMS, [ROOMS]: page([room('other@contoso.example')], next), [pageLine(next)]: page([room(ROOM[1])]) });

    expect(peopleIn(files)).not.toContain(ROOM[1]);
  });

  it('is found on the first page when the next one fails, and a room of before stays known', async () => {
    const files = world();
    const next = 'https://graph.example/places?$skip=100';
    await runWith(files, { ...WITH_ROOMS, [ROOMS]: page([room(ROOM[1])], next), [pageLine(next)]: REFUSED });
    expect(peopleIn(files)).not.toContain(ROOM[1]);
    for (const at of [18, 19, 20]) await runWith(files, { ...WITH_ROOMS, [ROOMS]: REFUSED }, day(at));

    expect(peopleIn(files)).not.toContain(ROOM[1]);
  });

  it('pages with no end stop at 20', async () => {
    const next = 'https://graph.example/places';
    const calls = await callsOf(world(), { ...WITH_ROOMS, [ROOMS]: page([], next), [pageLine(next)]: page([], next) });

    expect(calls.filter((name) => name !== 'list-groups')).toHaveLength(20);
  });
});

describe('a company that refuses the lists', () => {
  it('keeps all of them, behind the persons', async () => {
    const files = world();
    const { result } = await runWith(files, { ...DIRECTORY, [ROOMS]: REFUSED, [groupsLine(TEAM[1])]: REFUSED });

    expect(peopleIn(files)).toEqual([KIM[1], ROOM[1], SHARED[1], TEAM[1], QUIET[1]]);
    expect(result).toMatchObject({ value: { people: 5, noPerson: 0, lookedUp: 5, stopped: null } });
  });

  it('is asked again the next day, and one time a day', async () => {
    const files = world();
    const answers = { ...DIRECTORY, [ROOMS]: REFUSED, [groupsLine(TEAM[1])]: REFUSED };

    expect(await callsOf(files, answers)).toEqual(['list-rooms', 'list-groups']);
    expect(await callsOf(files, answers)).toEqual([]);
    expect(await callsOf(files, answers, day(18))).toEqual(['list-rooms', 'list-groups']);
  });
});

describe('the questions on rooms and groups', () => {
  it('are not asked when nobody is new or in doubt', async () => {
    const files = createFilesFake({ texts: { [INDEX]: mail({ from: OWNER, to: [KIM] }) } });

    expect([await callsOf(files, WITH_ROOMS), await callsOf(files, WITH_ROOMS, day(18))]).toEqual([['list-rooms'], []]);
  });

  it('a group is asked one time a week, and the rooms when a line in doubt is there or the list is a week old', async () => {
    const files = world();
    const noGroup = { ...WITH_ROOMS, [groupsLine(TEAM[1])]: page([]) };
    expect(await callsOf(files, noGroup)).toEqual(['list-rooms', 'list-groups']);
    expect(await callsOf(files, noGroup, day(18))).toEqual(['list-rooms']);

    expect(await callsOf(files, noGroup, day(24))).toEqual(['list-rooms', 'list-groups']);
  });

  it('the list of the rooms is made new after a week, also with nobody in doubt', async () => {
    const files = createFilesFake({ texts: { [INDEX]: mail({ from: OWNER, to: [ROOM, KIM] }) } });
    expect(await callsOf(files, WITH_ROOMS)).toEqual(['list-rooms']);
    expect(await callsOf(files, WITH_ROOMS, day(23))).toEqual([]);

    expect(await callsOf(files, WITH_ROOMS, day(24))).toEqual(['list-rooms']);
  });

  it('are not asked with no sign-in', async () => {
    const files = createFilesFake({ texts: { [INDEX]: mail({ from: OWNER, to: [ROOM, KIM] }) } });
    await runWith(files, WITH_ROOMS);

    expect(await callsOf(files, { ...WITH_ROOMS, [OWNER_LINE]: NO_SIGN_IN }, day(24))).toEqual([]);
  });

  it('at most 10 addresses in one question on groups, with a sign in the name written two times; a refused question stops no other address', async () => {
    const teams = Array.from({ length: 12 }, (_, at): Named => [`Team ${at}`, `o'team${String(at).padStart(2, '0')}@contoso.example`]);
    const strange: Named = ['Strange', 'a(b)=c@contoso.example'];
    const files = createFilesFake({ texts: { [INDEX]: [...teams, strange].map((team) => mail({ from: OWNER, to: [team] })).join('\n') } });
    const unknown = Object.fromEntries([...teams, strange].map(([, address]) => [lineOf(address), NOBODY]));
    const askedNow = async (): Promise<ReadonlyArray<string>> => {
      const { processes } = await runWith(files, unknown);
      return processes.started.flatMap(({ command }) => command.filter((part) => part.startsWith('--filter=')));
    };
    const questionOn = (some: ReadonlyArray<Named>): string => `--filter=mail eq '${some.map(([, address]) => address.replace("'", "''")).join("' or mail eq '")}'`;

    expect(await askedNow()).toEqual([questionOn(teams.slice(0, 10))]);
    expect(await askedNow()).toEqual([questionOn(teams.slice(10))]);
  });

  it('an address that was never asked comes first on the next day, after a refused question', async () => {
    const teams = Array.from({ length: 12 }, (_, at): Named => [`Team ${at}`, `team${String(at).padStart(2, '0')}@contoso.example`]);
    const files = createFilesFake({ texts: { [INDEX]: teams.flatMap((team) => [mail({ from: OWNER, to: [team] }), mail({ from: team, to: [OWNER] })]).join('\n') } });
    const unknown = Object.fromEntries(teams.map(([, address]) => [lineOf(address), NOBODY]));
    await runWith(files, unknown);
    const { processes } = await runWith(files, unknown, day(18));
    const filter = processes.started.flatMap(({ command }) => command.filter((part) => part.startsWith('--filter='))).join('');

    expect(filter.match(/team\d\d/g)?.slice(0, 3)).toEqual(['team10', 'team11', 'team00']);
  });

  it('have places of their own, outside the 40 of the day', async () => {
    const files = world({ [LOOKUPS]: JSON.stringify({ version: 1, day: '2026-12-17', count: 34, ownerDay: '2026-12-17' }) });

    expect(await callsOf(files, WITH_ROOMS)).toEqual(['list-rooms', 'list-groups']);
    expect(JSON.parse(textIn(files, LOOKUPS))).toMatchObject({ count: 38, roomsCount: 1, groupsCount: 1, roomsDay: '2026-12-17' });
  });
});

describe('a person with an empty profile', () => {
  it('leaves the end of the list when Microsoft 365 knows a title', async () => {
    const files = world();
    await runWith(files, WITH_ROOMS);
    const later = { ...WITH_ROOMS, [lineOf(QUIET[1])]: data(user('q', 'Robin Quiet', { department: 'Garden' })) };
    for (const at of [24, 25, 26]) await runWith(files, later, day(at));

    expect(peopleIn(files)).toEqual([KIM[1], QUIET[1], SHARED[1]]);
  });

  it('is never in doubt as the manager of the owner', async () => {
    const files = world();
    const manager = 'ask-marcel-office-read get-my-manager --select=id,displayName,mail,userPrincipalName,jobTitle,department --output=json';
    await runWith(files, { ...WITH_ROOMS, [manager]: data(user('q', 'Robin Quiet', { mail: QUIET[1] })) });

    expect(peopleIn(files)).toEqual([QUIET[1], KIM[1], SHARED[1]]);
  });

  it('is not in doubt any more after a title was known, also when the person left the list and comes back', async () => {
    const early = mail({ day: '2026-09-26', from: OWNER, to: [QUIET] });
    const files = createFilesFake({ texts: { [INDEX]: early } });
    await runWith(files, { ...WITH_ROOMS, [ROOMS]: page([]) });
    expect(JSON.parse(textIn(files, LOOKUPS))).toMatchObject({ odd: { [QUIET[1]]: '2026-12-17' } });
    await runWith(files, { ...WITH_ROOMS, [lineOf(QUIET[1])]: data(user('q', 'Robin Quiet', { jobTitle: 'Gardener' })) }, day(24));
    await runWith(files, WITH_ROOMS, day(26));
    expect(peopleIn(files)).toEqual([]);
    await files.writeText(INDEX, [mail({ day: '2026-12-26', from: OWNER, to: [QUIET] }), mail({ day: '2026-12-27', from: OWNER, to: [QUIET, KIM] })].join('\n'));
    await runWith(files, { ...WITH_ROOMS, [lineOf(QUIET[1])]: REFUSED }, day(28));

    expect(peopleIn(files)).toEqual([QUIET[1], KIM[1]]);
  });
});

describe('a list that is full', () => {
  const colleagues = Array.from({ length: 149 }, (_, at): Named => [`Person ${at}`, `p${String(at).padStart(3, '0')}@contoso.example`]);
  const NEW: Named = ['New Person', 'new@contoso.example'];
  const titled = Object.fromEntries([...colleagues, NEW].map(([name, address]) => [lineOf(address), data(user(address, name, { jobTitle: 'Buyer' }))]));
  const answers = { ...titled, [lineOf(SHARED[1])]: data(user('s', 'Import Desk')), [ROOMS]: page([]) };
  const wrote = (at: string, [name, address]: Named): string => mail({ day: at, from: OWNER, to: [[name, address]] });

  it('gives the place of a line in doubt to a person, for good', async () => {
    const lines = [...colleagues.map((one) => wrote('2026-12-10', one)), wrote('2026-12-10', SHARED), wrote('2026-12-11', SHARED)];
    const files = createFilesFake({ texts: { [INDEX]: lines.join('\n') } });
    for (const at of [17, 18, 19, 20]) await runWith(files, answers, day(at));
    expect(peopleIn(files)).toHaveLength(150);
    expect(peopleIn(files).at(-1)).toBe(SHARED[1]);
    await files.writeText(INDEX, [...lines, wrote('2026-12-20', NEW)].join('\n'));

    for (const at of [21, 22, 23]) {
      const { asked } = await runWith(files, answers, day(at));
      expect(peopleIn(files)).toContain(NEW[1]);
      expect(peopleIn(files)).not.toContain(SHARED[1]);
      expect(asked).not.toContain(SHARED[1]);
    }
  });
});

describe('a line with two addresses', () => {
  it('is in doubt only when Microsoft 365 knows none of the two', async () => {
    const { files, input } = await listWith({ key: '<m1>', from: ROBIN, text: 'Hello' });
    const old = 'kim.old@contoso.example';
    await input({ op: 'join', address: old, to: KIM[1], owner: true });
    const answers = { [lineOf(old)]: NOBODY, [lineOf(KIM[1])]: REFUSED };

    expect(await callsOf(files, answers)).toEqual([]);
    expect(await callsOf(files, answers, day(18))).toEqual([]);
    expect(textIn(files, FILE).split('\n').at(-2)).not.toContain(old);
    expect(await callsOf(files, { ...answers, [lineOf(KIM[1])]: NOBODY }, day(19))).toEqual(['list-groups']);
    expect(textIn(files, FILE).split('\n').at(-2)).toContain(old);
  });
});
