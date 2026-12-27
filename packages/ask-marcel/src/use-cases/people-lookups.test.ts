import { describe, expect, it } from 'bun:test';
import { ALONE, askedIn, data, lineOf, LOOKUPS, MANAGER_LINE, NOBODY, OWNER_LINE, REPORTS_LINE, runWith, SLOW, user } from '../test-helpers/directory-world.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { INDEX, KIM, mail, OWNER, peopleIn, ROBIN_MAIL, runsOf } from '../test-helpers/mail-lines.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { FILE, STATE, textIn } from '../test-helpers/table-world.ts';

const world = (lines: ReadonlyArray<string>): FilesFake => createFilesFake({ texts: { [INDEX]: lines.join('\n') } });
const TEAM = 'team@contoso.example';
const KIM_USER = user('k', 'Kim B. Sample', { mail: KIM[1], jobTitle: 'Buyer', department: 'Purchasing', manager: { id: 'j', displayName: 'Jane Doe' } });
const rowsIn = (files: FilesFake): ReadonlyArray<string> => textIn(files, FILE).split('\n').slice(-3, -1);

describe('the title and the manager of a person of the company', () => {
  it('come from Microsoft 365, and a person of another company is not looked up', async () => {
    const files = world([mail({ day: '2026-12-02', from: OWNER, to: [KIM] }), mail({ day: '2026-12-01', from: OWNER, to: [ROBIN_MAIL] })]);
    const { result, asked, processes } = await runWith(files, { [lineOf(KIM[1])]: data(KIM_USER) });

    expect(result).toMatchObject({ ok: true, value: { people: 2, lookedUp: 1, noPerson: 0, stopped: null } });
    expect(asked).toEqual([KIM[1]]);
    expect(processes.started.at(-1)).toMatchObject({ cwd: '/work', timeoutMs: 15_000, wholeStdout: true });
    expect(rowsIn(files)).toEqual([
      '| 1 | Kim B. Sample | kim@contoso.example |  |  | Buyer, Purchasing | Jane Doe |  | Microsoft 365 | yes |',
      '| 2 | Robin Example | robin@northwind.example |  |  |  |  |  | mail | yes |',
    ]);
  });

  it('never write over a title of the owner', async () => {
    const files = world([mail({ from: OWNER, to: [KIM] })]);
    await runWith(files, { [lineOf(KIM[1])]: data(KIM_USER) });
    await files.writeText(FILE, textIn(files, FILE).replace('Buyer, Purchasing', 'Head buyer'));
    const { asked } = await runWith(files, { [lineOf(KIM[1])]: data({ ...KIM_USER, manager: { displayName: 'Robin New' } }) }, '2026-12-24T08:00:00Z');

    expect(asked).toEqual([KIM[1]]);
    expect(textIn(files, FILE)).toContain('| Head buyer | Robin New |  | Microsoft 365 | you |');
  });

  it('an answer with no name keeps the name of the list', async () => {
    const files = world([mail({ from: OWNER, to: [KIM] })]);
    await runWith(files, { [lineOf(KIM[1])]: data({ ...KIM_USER, displayName: ' ' }) });

    expect(textIn(files, FILE)).toContain('| 1 | Kim Sample | kim@contoso.example |  |  | Buyer, Purchasing |');
  });

  it('a long title is cut', async () => {
    const files = world([mail({ from: OWNER, to: [KIM] })]);
    await runWith(files, { [lineOf(KIM[1])]: data({ ...KIM_USER, jobTitle: 'x'.repeat(500) }) });

    expect(textIn(files, FILE)).toContain(`| ${'x'.repeat(80)} | Jane Doe |`);
  });

  it('a title with no department, and a department with no title, have no comma', async () => {
    const lines = ['a', 'b'].map((name) => mail({ from: OWNER, to: [[name, `${name}@contoso.example`]] }));
    const files = world(lines);
    await runWith(files, {
      [lineOf('a@contoso.example')]: data(user('a', 'Ann', { jobTitle: 'Buyer' })),
      [lineOf('b@contoso.example')]: data(user('b', 'Ben', { department: 'Legal' })),
    });

    expect(textIn(files, FILE)).toContain('| Ann | a@contoso.example |  |  | Buyer |  |');
    expect(textIn(files, FILE)).toContain('| Ben | b@contoso.example |  |  | Legal |  |');
  });
});

const withKim = async (): Promise<FilesFake> => {
  const files = world([mail({ from: OWNER, to: [KIM] })]);
  await runWith(files, { [lineOf(KIM[1])]: data(KIM_USER) });
  return files;
};

describe('a line in which the owner puts another person', () => {
  const ROB = 'rob@contoso.example';
  const ROB_USER = user('rob', 'Rob New', { jobTitle: 'Planner' });
  const toRob = (text: string): string => text.replace(/\| Kim (?:B\. )?Sample \| kim@contoso\.example \|/, () => `| Rob New | ${ROB} |`);

  it('loses the title and the manager of the first one, and the new one is looked up at once', async () => {
    const files = await withKim();
    await files.writeText(FILE, toRob(textIn(files, FILE)));
    const { asked } = await runWith(files, { [lineOf(ROB)]: data(ROB_USER) });

    expect(asked).toEqual([ROB]);
    expect(textIn(files, FILE)).toContain(`| 1 | Rob New | ${ROB} |  |  | Planner |  |  | Microsoft 365 | you |`);
  });

  it('has no title when the look-up of the new one fails, or when it is a person of another company', async () => {
    const files = await withKim();
    await files.writeText(FILE, toRob(textIn(files, FILE)));
    await runWith(files, { [lineOf(ROB)]: SLOW });
    expect(textIn(files, FILE)).toContain(`| 1 | Rob New | ${ROB} |  |  |  |  |  | mail | you |`);

    const other = await withKim();
    await other.writeText(FILE, textIn(other, FILE).replace(KIM[1], 'kim@fabrikam.example'));
    await runWith(other, {});
    expect(textIn(other, FILE)).toContain('| 1 | Kim B. Sample | kim@fabrikam.example |  |  |  |  |  | mail | you |');
  });

  it('keeps what the owner wrote there, and loses the old title also with no mail index', async () => {
    const files = await withKim();
    await files.writeText(FILE, toRob(textIn(files, FILE)).replace('Jane Doe', 'Ann Boss'));
    const texts = Object.fromEntries(Object.entries(files.written).filter(([path]) => path !== INDEX));
    const alone = createFilesFake({ texts });
    await runWith(alone, {});

    expect(textIn(alone, FILE)).toContain(`| 1 | Rob New | ${ROB} |  |  |  | Ann Boss |  | mail |`);
  });

  it('with an old address behind the good one still gets a new title', async () => {
    const files = await withKim();
    const OLD = 'kim.old@contoso.example';
    await files.writeText(
      FILE,
      textIn(files, FILE).replace(KIM[1], () => `${KIM[1]}; ${OLD}`)
    );
    const answers = { [lineOf(OLD)]: NOBODY, [lineOf(KIM[1])]: data({ ...KIM_USER, jobTitle: 'Head' }) };
    expect(await askedIn(files, answers, '2026-12-18T08:00:00Z')).toEqual([OLD]);
    expect(await askedIn(files, answers, '2026-12-24T08:00:00Z')).toEqual([KIM[1]]);

    expect(textIn(files, FILE)).toContain('| Head, Purchasing |');
    expect(await askedIn(files, answers, '2026-12-31T08:00:00Z')).toEqual([KIM[1]]);
  });

  it('a second address beside the first one changes nothing', async () => {
    const files = await withKim();
    await files.writeText(
      FILE,
      textIn(files, FILE).replace(KIM[1], () => `${KIM[1]}; kim@home.example`)
    );
    await runWith(files, {});

    expect(textIn(files, FILE)).toContain('| Buyer, Purchasing | Jane Doe |');
  });

  it('does not get the title of the first one when the owner saves during the look-up', async () => {
    const files = world([mail({ from: OWNER, to: [KIM] })]);
    await runWith(files, { [lineOf(KIM[1])]: SLOW });
    const processes = createProcessesFake({ ...ALONE, [lineOf(KIM[1])]: data(KIM_USER) });
    const saving = {
      ...processes,
      run: async (...call: Parameters<typeof processes.run>): ReturnType<typeof processes.run> => {
        if (call[0].join(' ') === lineOf(KIM[1])) await files.writeText(FILE, toRob(textIn(files, FILE)));
        return processes.run(...call);
      },
    };
    const done = await runsOf(files, '2026-12-18T08:00:00Z', createLoggerFake(), saving);

    expect(done).toMatchObject({ value: { lookedUp: 1 } });
    expect(textIn(files, FILE)).toContain(`| 1 | Rob New | ${ROB} |  |  |  |  |  | mail |`);
  });

  it('a state file with a wrong source is refused', async () => {
    const files = await withKim();
    await files.writeText(STATE, textIn(files, STATE).replace(/"sources": \[[^\]]*\]/, '"sources": 7'));
    const { result } = await runWith(files, {});

    expect(result).toMatchObject({ ok: false, error: { cause: 'invalid-state' } });
  });
});

describe('an address that Microsoft 365 does not know', () => {
  const toTeam = mail({ from: OWNER, to: [['Team', TEAM]] });

  const NEXT = '2026-12-18T08:00:00Z';

  it('leaves the list when it never wrote a mail, after the same answer on two days: it is a group', async () => {
    const files = world([toTeam]);
    const first = await runWith(files, { [lineOf(TEAM)]: NOBODY });
    expect(first.result).toMatchObject({ value: { people: 1, lookedUp: 1, noPerson: 0 } });
    expect(await askedIn(files, { [lineOf(TEAM)]: NOBODY })).toEqual([]);
    expect(peopleIn(files)).toEqual([TEAM]);
    const second = await runWith(files, { [lineOf(TEAM)]: NOBODY }, NEXT);

    expect(second.result).toMatchObject({ value: { people: 0, lookedUp: 1, noPerson: 1 } });
    expect(await askedIn(files, {}, '2026-12-19T08:00:00Z')).toEqual([]);
    expect(peopleIn(files)).toEqual([]);
  });

  it('stays when the second answer knows it, and begins again after that', async () => {
    const files = world([toTeam]);
    await runWith(files, { [lineOf(TEAM)]: NOBODY });
    await runWith(files, { [lineOf(TEAM)]: data(user('t', 'Team Lead')) }, NEXT);
    await runWith(files, { [lineOf(TEAM)]: NOBODY }, '2026-12-25T08:00:00Z');

    expect(peopleIn(files)).toEqual([TEAM]);
  });

  it('stays when it wrote a mail: it is an older address of a person', async () => {
    const files = world([mail({ day: '2026-06-01', from: OWNER, to: [KIM] }), mail({ from: KIM, to: [OWNER] })]);
    await runWith(files, { [lineOf(KIM[1])]: NOBODY });
    const { result } = await runWith(files, { [lineOf(KIM[1])]: NOBODY }, NEXT);

    expect(result).toMatchObject({ value: { people: 1, lookedUp: 1, noPerson: 0 } });
    expect(rowsIn(files)[1]).toContain('| Kim Sample | kim@contoso.example |  |  |  |  |  | mail | yes |');
  });

  it('comes back when it writes', async () => {
    const files = world([toTeam]);
    await runWith(files, { [lineOf(TEAM)]: NOBODY });
    await runWith(files, { [lineOf(TEAM)]: NOBODY }, NEXT);
    expect(peopleIn(files)).toEqual([]);
    await files.writeText(INDEX, [toTeam, mail({ from: ['Team', TEAM], to: [OWNER] })].join('\n'));
    await runWith(files, { [lineOf(TEAM)]: NOBODY }, '2026-12-19T08:00:00Z');

    expect(peopleIn(files)).toEqual([TEAM]);
  });

  it('stays when the owner wrote in its line', async () => {
    const files = world([toTeam]);
    await runWith(files, { [lineOf(TEAM)]: data(user('t', 'Team')) });
    await files.writeText(FILE, textIn(files, FILE).replace('| Team |', '| Our team |'));
    await runWith(files, { [lineOf(TEAM)]: NOBODY }, '2026-12-24T08:00:00Z');
    await runWith(files, { [lineOf(TEAM)]: NOBODY }, '2026-12-25T08:00:00Z');

    expect(peopleIn(files)).toEqual([TEAM]);
  });

  it('is looked up again after 90 days', async () => {
    const files = world([toTeam]);
    const known = (day: string): string => JSON.stringify({ version: 1, ownerDay: '2026-12-17', nobody: { [TEAM]: day } });
    await files.writeText(LOOKUPS, known('2026-09-19'));
    expect(await askedIn(files, {})).toEqual([]);
    await files.writeText(LOOKUPS, known('2026-09-18'));
    expect(await askedIn(files, {})).toEqual([TEAM]);
  });
});

describe('the owner, their manager and their reports', () => {
  const boss = user('m', 'Morgan Lead', { userPrincipalName: 'Morgan@contoso.example' });
  const report = user('r', 'Rae Report', { mail: 'rae@contoso.example' });
  const circle = { ...ALONE, [MANAGER_LINE]: data(boss), [REPORTS_LINE]: data({ value: [report, {}] }) };

  it('the manager and the reports are on the list, also with no mail, and first', async () => {
    const files = world([mail({ from: OWNER, to: [KIM] })]);
    await runWith(files, circle);
    expect(peopleIn(files)).toEqual(['morgan@contoso.example', 'rae@contoso.example', KIM[1]]);

    await runWith(files, circle, '2026-12-18T08:00:00Z');
    expect(peopleIn(files)).toEqual(['morgan@contoso.example', 'rae@contoso.example', KIM[1]]);
  });

  it('stay on the list when Microsoft 365 does not know their address', async () => {
    const files = world([mail({ from: OWNER, to: [KIM] })]);
    const nobody = { ...circle, [lineOf('morgan@contoso.example')]: NOBODY, [lineOf('rae@contoso.example')]: NOBODY };
    for (const day of ['17', '18', '19', '25', '26']) await runWith(files, nobody, `2026-12-${day}T08:00:00Z`);

    expect(peopleIn(files)).toEqual(['morgan@contoso.example', 'rae@contoso.example', KIM[1]]);
  });

  it('a person who is no longer a report, and has no contact, leaves', async () => {
    const files = world([mail({ from: OWNER, to: [KIM] })]);
    await runWith(files, circle);
    await runWith(files, ALONE, '2026-12-24T08:00:00Z');

    expect(peopleIn(files)).toEqual([KIM[1]]);
  });

  it('another address of the owner is no person, also when it writes', async () => {
    const alias = 'a.owner@contoso.example';
    const files = world([mail({ from: OWNER, to: [KIM] }), mail({ from: ['Alex', alias], to: [OWNER] })]);
    const { result } = await runWith(files, { [lineOf(alias)]: data(user('owner', 'Alex Owner')) });
    expect(result).toMatchObject({ value: { people: 1, noPerson: 1 } });
    await runWith(files, {}, '2027-01-20T08:00:00Z');

    expect(peopleIn(files)).toEqual([KIM[1]]);
  });

  it('are looked up one time in 7 days', async () => {
    const files = world([mail({ from: OWNER, to: [KIM] })]);
    const asksOwner = async (now: string): Promise<boolean> => {
      const { processes } = await runWith(files, {}, now);
      return processes.started.some(({ command }) => command.join(' ') === OWNER_LINE);
    };

    expect(await asksOwner('2026-12-17T08:00:00Z')).toBe(true);
    expect(await asksOwner('2026-12-23T08:00:00Z')).toBe(false);
    expect(await asksOwner('2026-12-24T08:00:00Z')).toBe(true);
  });
});
