import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import type { Named } from '../test-helpers/mail-lines.ts';
import { KIM, mail, OWNER, peopleIn, refreshOn, ROBIN_MAIL, runsOf } from '../test-helpers/mail-lines.ts';
import type { FilesFake } from '../test-helpers/files-fake.ts';
import { FILE, STATE, textIn } from '../test-helpers/table-world.ts';

const TO_BOTH = mail({ day: '2026-12-10', from: OWNER, to: [KIM, ROBIN_MAIL] });
const LATER = '2027-03-20T08:00:00Z';

// The two files after a count, with a change that the owner made in the list.
const kept = (files: FilesFake, change = (text: string): string => text): Readonly<Record<string, string>> => ({
  [FILE]: change(textIn(files, FILE)),
  [STATE]: textIn(files, STATE),
});

const crowd = (count: number, name = 'p'): ReadonlyArray<Named> => Array.from({ length: count }, (_, at): Named => [`Person ${name}${at}`, `${name}${at}@contoso.example`]);
const oneMailEach = (people: ReadonlyArray<Named>, day: string): ReadonlyArray<string> => people.map((person) => mail({ day, from: OWNER, to: [person] }));

describe('a person on the list', () => {
  it('leaves 90 days after the last contact, and comes back with a new one', async () => {
    const first = await refreshOn([TO_BOTH]);
    const later = await refreshOn([TO_BOTH, mail({ day: '2027-03-01', from: OWNER, to: [KIM] })], kept(first.files), LATER);

    const lastDay = await refreshOn([], kept(first.files), '2027-03-10T08:00:00Z');
    expect(lastDay.result).toMatchObject({ value: { people: 2, left: 0 } });
    expect(peopleIn(later.files)).toEqual([KIM[1]]);
    expect(later.result).toMatchObject({ value: { people: 1, added: 0, left: 1 } });

    const back = await refreshOn([mail({ day: '2027-03-19', from: OWNER, to: [ROBIN_MAIL] })], kept(later.files), LATER);

    expect(peopleIn(back.files)).toEqual([KIM[1], ROBIN_MAIL[1]]);
  });

  it('stays when a new copy of the mail does not hold the old days', async () => {
    const first = await refreshOn([TO_BOTH]);
    const { files, result } = await refreshOn([mail({ day: '2026-12-16', from: OWNER, to: [['Jane Doe', 'jane@contoso.example']] })], kept(first.files));

    expect(peopleIn(files)).toEqual([KIM[1], ROBIN_MAIL[1], 'jane@contoso.example']);
    expect(result).toMatchObject({ value: { people: 3, added: 1, left: 0 } });
  });

  it('stays when the store has no mail index: nobody is counted', async () => {
    const first = await refreshOn([TO_BOTH]);
    const files = createFilesFake({ texts: kept(first.files) });

    expect(await runsOf(files, LATER)).toMatchObject({ ok: true, value: { people: 2, added: 0, left: 0, counted: false } });
    expect(files.written).toEqual({});
  });

  it('stays for ever when the owner wrote in the line', async () => {
    const first = await refreshOn([TO_BOTH]);
    const { files } = await refreshOn(
      [],
      kept(first.files, (text) => text.replace('robin@northwind.example |  |  |', 'robin@northwind.example |  | supplier |')),
      LATER
    );

    expect(peopleIn(files)).toEqual([ROBIN_MAIL[1]]);
    expect(textIn(files, FILE)).toContain('| 2 | Robin Example | robin@northwind.example |  | supplier |  |  |  | mail | you |');
  });

  it('does not come back when the owner took out the line', async () => {
    const first = await refreshOn([TO_BOTH]);
    const { files, result } = await refreshOn(
      [TO_BOTH],
      kept(first.files, (text) => text.replace(/^\| 2 .*\n/m, ''))
    );

    expect(result).toMatchObject({ value: { people: 1, added: 0, left: 0 } });
    expect(JSON.parse(textIn(files, STATE))).toMatchObject({ book: { gone: [ROBIN_MAIL[1]] } });
  });

  it('is one person with each address that the owner writes in the line, and with the old one', async () => {
    const first = await refreshOn([mail({ from: OWNER, to: [KIM] })]);
    const home: Named = ['Kim', 'kim@home.example'];
    const texts = kept(first.files, (text) => text.replace(KIM[1], () => home[1]));
    const { files, result } = await refreshOn([mail({ day: '2026-12-11', from: OWNER, to: [home] }), mail({ day: '2026-12-12', from: OWNER, to: [KIM] })], texts);

    expect(result).toMatchObject({ value: { people: 1, added: 0 } });
    expect(JSON.parse(textIn(files, STATE))).toMatchObject({ book: { rows: [{ last: '2026-12-12' }] } });
  });

  it('is two persons again when the owner takes the second address out of the line', async () => {
    const first = await refreshOn([TO_BOTH]);
    const joined = await refreshOn(
      [TO_BOTH],
      kept(first.files, (text) => text.replace(/^\| 2 .*\n/m, '').replace(KIM[1], () => `${KIM[1]}; ${ROBIN_MAIL[1]}`))
    );
    expect(joined.result).toMatchObject({ value: { people: 1, added: 0 } });
    const apart = await refreshOn(
      [TO_BOTH, mail({ day: '2026-12-12', from: OWNER, to: [ROBIN_MAIL] })],
      kept(joined.files, (text) => text.replace(`; ${ROBIN_MAIL[1]}`, ''))
    );

    expect(apart.result).toMatchObject({ value: { people: 2, added: 1 } });
    expect(textIn(apart.files, FILE)).toContain('| Robin Example | robin@northwind.example |');
    expect(JSON.parse(textIn(apart.files, STATE))).toMatchObject({ book: { rows: [{ last: '2026-12-10' }, { last: '2026-12-12' }] } });
  });

  it('is still one person when the owner corrects one of the two addresses', async () => {
    const first = await refreshOn([mail({ from: OWNER, to: [KIM] })]);
    const two = await refreshOn(
      [],
      kept(first.files, (text) => text.replace(KIM[1], () => `${KIM[1]}; kimm@home.example`))
    );
    const corrected = await refreshOn(
      [mail({ from: OWNER, to: [['Kim', 'kimm@home.example']] })],
      kept(two.files, (text) => text.replace('kimm@', 'kim@'))
    );

    expect(corrected.result).toMatchObject({ value: { people: 1, added: 0 } });
  });

  it('is the line of the program again when the owner takes the change back', async () => {
    const first = await refreshOn([TO_BOTH]);
    const own = await refreshOn(
      [],
      kept(first.files, (text) => text.replace('Robin Example', 'Rob'))
    );
    expect(textIn(own.files, FILE)).toContain('| Rob | robin@northwind.example |  |  |  |  |  | mail | you |');
    const back = await refreshOn(
      [],
      kept(own.files, (text) => text.replace('| Rob |', '| Robin Example |'))
    );

    expect(textIn(back.files, FILE)).toContain('| Robin Example | robin@northwind.example |  |  |  |  |  | mail | yes |');
  });

  it('gets the name when a later mail gives it, and keeps the name that it has', async () => {
    const first = await refreshOn([mail({ from: OWNER, to: [[KIM[1], KIM[1]]] })]);
    const second = await refreshOn([mail({ from: OWNER, to: [KIM] })], kept(first.files));

    expect(textIn(first.files, FILE)).toContain('| 1 | kim@contoso.example | kim@contoso.example |');
    expect(textIn(second.files, FILE)).toContain('| 1 | Kim Sample | kim@contoso.example |');

    const third = await refreshOn([mail({ day: '2026-12-12', from: OWNER, to: [['Another Name', KIM[1]]] })], kept(second.files));

    expect(third.result).toMatchObject({ ok: true });
    expect(textIn(third.files, FILE)).toBe('');
  });

  it('nothing is counted into a list that the program does not know for sure', async () => {
    const first = await refreshOn([TO_BOTH]);
    const { files, result } = await refreshOn(
      [TO_BOTH],
      kept(first.files, (text) => text.replace('| Name |', '| Person |'))
    );

    expect(result).toMatchObject({ ok: false, error: { step: 'people', cause: 'unsure-table' } });
    expect(files.written).toEqual({});
  });
});

describe('a list of 150 people', () => {
  it('takes the 150 with the most days of contact', async () => {
    const { files, result } = await refreshOn([...oneMailEach(crowd(150), '2026-12-10'), ...oneMailEach([KIM], '2026-12-01'), ...oneMailEach([KIM], '2026-12-02')]);

    expect(result).toMatchObject({ value: { people: 150, added: 150 } });
    expect(peopleIn(files)[0]).toBe(KIM[1]);
    expect(peopleIn(files)).not.toContain('p149@contoso.example');
  });

  it('changes nobody between persons with as much contact', async () => {
    const first = await refreshOn(oneMailEach(crowd(150), '2026-12-10'));
    const { result } = await refreshOn([...oneMailEach(crowd(5, 'new'), '2026-12-10'), ...oneMailEach(crowd(150), '2026-12-10')], kept(first.files));

    expect(result).toMatchObject({ value: { people: 150, added: 0, left: 0 } });
  });

  it('gives a place to a person with more contact, never the place of a line of the owner', async () => {
    const first = await refreshOn(oneMailEach(crowd(150), '2026-12-10'));
    const texts = kept(first.files, (text) => text.replace('| p0@contoso.example |  |  |', '| p0@contoso.example |  | client |'));
    const { files, result } = await refreshOn([...oneMailEach([KIM], '2026-12-11'), ...oneMailEach(crowd(150).slice(1), '2026-12-10')], texts);

    expect(result).toMatchObject({ value: { people: 150, added: 1, left: 1 } });
    expect(peopleIn(files)[0]).toBe('p0@contoso.example');
    expect(peopleIn(files)).toContain(KIM[1]);
  });

  it('takes nobody when the owner wrote more than 150 lines', async () => {
    const first = await refreshOn([TO_BOTH]);
    const lines = crowd(151).map(([name, address]) => `|  | ${name} | ${address} |  |  |  |  |  |  |  |\n`);
    const { result } = await refreshOn(
      [mail({ from: OWNER, to: [['New', 'new@contoso.example']] })],
      kept(first.files, (text) => text.replace(/^\| 1 .*\n\| 2 .*\n/m, () => lines.join('')))
    );

    expect(result).toMatchObject({ value: { people: 151, added: 0, left: 0 } });
  });
});
