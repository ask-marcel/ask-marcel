import { describe, expect, it } from 'bun:test';
import { INDEX, KIM, runsOf } from '../test-helpers/mail-lines.ts';
import { APART, cellsAt, JANE, listWith, NEW_ROBIN, ownerWrites, ROBIN } from '../test-helpers/people-ops-world.ts';
import { FILE, STATE, textIn } from '../test-helpers/table-world.ts';

const FROM_KNOWN = { key: '<m1>', from: ROBIN, text: `My other address is <${NEW_ROBIN}>.` };
const byMail = { op: 'join', address: NEW_ROBIN, to: ROBIN, message: '<m1>' };
const byOwner = { op: 'join', address: JANE, to: ROBIN, owner: true };
const OWN = 'the owner wrote the addresses of this person: only the owner changes them, in the file';

describe('two addresses of one person', () => {
  it('are joined with no question when the known address names the second one', async () => {
    const { files, input } = await listWith(FROM_KNOWN);

    expect(await input(byMail)).toMatchObject({ value: { people: 3, done: 1, refused: [] } });
    expect(cellsAt(files, ROBIN).slice(0, 2)).toEqual(['Robin Example', `${ROBIN}; ${NEW_ROBIN}`]);
    expect(files.written[APART]).toBeUndefined();
    expect(await input(byMail)).toMatchObject({ value: { done: 1 } });
    expect(cellsAt(files, ROBIN)[1]).toBe(`${ROBIN}; ${NEW_ROBIN}`);
  });

  it.each([
    [
      'the new address says it itself',
      { ...FROM_KNOWN, from: NEW_ROBIN, name: 'Robin Example', text: `I am Robin, ${ROBIN}. My new address: ${NEW_ROBIN}` },
      'the mail is not from a known address of this person. A new address is no proof of itself: ask the owner',
    ],
    ['the own text does not name it', { ...FROM_KNOWN, text: 'Hello' }, 'the own text of the mail does not name the second address'],
    ['the text names a longer address', { ...FROM_KNOWN, text: `x${NEW_ROBIN} and ${NEW_ROBIN}.attack` }, 'the own text of the mail does not name the second address'],
    ['the copy has no such mail', { ...FROM_KNOWN, key: '<m9>' }, 'the copy has no such mail'],
  ])('are not joined when %s', async (_name, sent, why) => {
    const { files, input } = await listWith(sent);

    expect(await input(byMail)).toMatchObject({ value: { done: 0, refused: [{ at: 1, why }] } });
    expect(textIn(files, FILE)).not.toContain(NEW_ROBIN);
  });

  it('two lines become one: the facts of the second one fill the empty cells', async () => {
    const { files, input } = await listWith({ key: '<m1>', from: JANE, text: 'Contoso Parts' }, { key: '<m2>', from: ROBIN, text: 'paper' });
    await input({ op: 'fact', address: JANE, message: '<m1>', company: 'Contoso Parts', about: 'glass' }, { op: 'fact', address: ROBIN, message: '<m2>', about: 'paper' });

    expect(await input(byOwner)).toMatchObject({ value: { people: 2, done: 1 } });
    expect(cellsAt(files, ROBIN)).toEqual(['Robin Example', `${ROBIN}; ${JANE}`, 'Contoso Parts', '', '', '', 'paper', 'mail 2026-12-11', 'yes']);
    await runsOf(files);
    expect(textIn(files, FILE).split(JANE)).toHaveLength(2);
    expect(JSON.parse(textIn(files, STATE))).toMatchObject({ book: { gone: [] } });
  });

  it('the line in which the owner wrote stays', async () => {
    const { files, input } = await listWith();
    await ownerWrites(files, `${JANE} |  |  |`, `${JANE} |  | client |`);
    await input(byOwner);

    expect(cellsAt(files, JANE).slice(0, 4)).toEqual(['Jane Doe', `${JANE}; ${ROBIN}`, '', 'client']);
  });

  it('with words of the owner in the two lines, only the owner joins them', async () => {
    const { files, input } = await listWith();
    await ownerWrites(files, `${JANE} |  |  |`, `${JANE} |  | client |`);
    await ownerWrites(files, `${ROBIN} |  |  |`, `${ROBIN} |  | supplier |`);

    expect(await input(byOwner)).toMatchObject({ value: { people: 3, refused: [{ why: 'the owner wrote in the two lines: only the owner joins them, in the file' }] } });
  });

  it('with addresses that the owner wrote, only the owner changes them', async () => {
    const { files, input } = await listWith();
    await ownerWrites(files, ROBIN, `${ROBIN}; ${NEW_ROBIN}`);

    expect(await input(byOwner, { op: 'split', address: NEW_ROBIN })).toMatchObject({
      value: {
        done: 0,
        refused: [
          { at: 1, why: OWN },
          { at: 2, why: OWN },
        ],
      },
    });
  });

  it('needs a person that is on the list', async () => {
    const { input } = await listWith();

    expect(await input({ ...byOwner, to: 'no@contoso.example' })).toMatchObject({ value: { refused: [{ why: 'the address is not on the list: to' }] } });
  });
});

describe('a person that is split again', () => {
  it('is two persons, each with their own contacts, and only the owner joins them again', async () => {
    const { files, input } = await listWith({ ...FROM_KNOWN, text: `Also ${JANE}` });
    await input({ ...byMail, address: JANE });

    expect(await input({ op: 'split', address: JANE })).toMatchObject({ value: { people: 3, done: 1 } });
    expect(cellsAt(files, ROBIN)[1]).toBe(ROBIN);
    expect(cellsAt(files, JANE)).toEqual(['Robin Example', JANE, '', '', '', '', '', 'mail', 'yes']);
    expect(JSON.parse(files.written[APART] ?? '')).toEqual({ version: 1, pairs: [[JANE, ROBIN]] });
    expect(await runsOf(files)).toMatchObject({ value: { people: 3, added: 0, left: 0, sameName: [] } });
    expect(await input({ ...byMail, address: JANE })).toMatchObject({ value: { refused: [{ why: 'the owner said that these are two persons' }] } });
    expect(await input({ op: 'join', address: ROBIN, to: JANE, message: '<m1>' })).toMatchObject({ value: { refused: [{ why: 'the owner said that these are two persons' }] } });
    expect(await input(byOwner)).toMatchObject({ value: { people: 2, done: 1 } });
    expect(JSON.parse(files.written[APART] ?? '')).toEqual({ version: 1, pairs: [] });
  });

  it.each([
    [ROBIN, 'this person has only one address'],
    ['no@contoso.example', 'the address is not on the list'],
  ])('is refused: %s', async (address, why) => {
    const { input } = await listWith();

    expect(await input({ op: 'split', address })).toMatchObject({ value: { done: 0, refused: [{ at: 1, why }] } });
  });
});

const twins = async (): ReturnType<typeof listWith> => {
  const world = await listWith();
  await world.files.writeText(INDEX, textIn(world.files, INDEX).split('\n', 1).join('').replace('"Jane Doe"', '"ROBIN Example"'));
  await ownerWrites(world.files, 'Jane Doe', 'ROBIN Example');
  return world;
};

describe('two persons with one name', () => {
  it('are named by their numbers until the owner says no', async () => {
    const { files, input } = await twins();

    expect(await runsOf(files)).toMatchObject({ value: { sameName: [[2, 3]] } });
    expect(await input({ op: 'apart', address: JANE, to: ROBIN }, { op: 'apart', address: ROBIN, to: JANE })).toMatchObject({ value: { done: 2 } });
    expect(JSON.parse(files.written[APART] ?? '')).toEqual({ version: 1, pairs: [[JANE, ROBIN]] });
    expect(await runsOf(files)).toMatchObject({ value: { sameName: [] } });
  });

  it('are not named when the no of the owner cannot be read, and then no operation is done', async () => {
    const { files, input } = await twins();
    for (const text of ['{', '{"version":2,"pairs":[]}', '{"version":1}', '{"version":1,"pairs":[["a"]]}', '{"version":1,"pairs":[["a",7]]}', '{"version":1,"pairs":["ab"]}']) {
      await files.writeText(APART, text);

      expect(await runsOf(files)).toMatchObject({ ok: true, value: { sameName: [] } });
      expect(await input(byOwner)).toMatchObject({ ok: false, error: { step: 'people', cause: 'invalid-state' } });
      expect(files.written[APART]).toBe(text);
    }
  });

  it('two persons with no name are no question', async () => {
    const { files } = await listWith();
    await ownerWrites(files, 'Jane Doe', '');
    await ownerWrites(files, 'Kim Sample', '');

    expect(textIn(files, FILE)).toContain(`|  | ${KIM[1]} |`);
    const result = await runsOf(files, '2027-06-01T08:00:00Z');
    expect(result).toMatchObject({ value: { people: 2, sameName: [] } });
  });

  it('that are one line cannot be apart: that is a split', async () => {
    const { input } = await listWith();
    await input(byOwner);

    expect(await input({ op: 'apart', address: JANE, to: ROBIN })).toMatchObject({ value: { refused: [{ why: 'they are one person in the list: use split' }] } });
  });
});
