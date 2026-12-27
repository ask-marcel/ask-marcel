import { describe, expect, it } from 'bun:test';
import { INDEX, KIM, mail, OWNER, runsOf } from '../test-helpers/mail-lines.ts';
import { APART, cellsAt, JANE, listWith, NEW_ROBIN, ownerWrites, ROBIN } from '../test-helpers/people-ops-world.ts';
import { FILE, HOME, STATE, textIn } from '../test-helpers/table-world.ts';
import { applyPeopleInput } from './people-input.ts';

// What a mail proves, when it names a second address of a known person.
const HOME_ROBIN = 'other@home.example';
const join = (address: string, to = ROBIN): Readonly<Record<string, string>> => ({ op: 'join', address, to, message: '<m1>' });
const reasonFor = async (address: string, text = `My other address is ${address}.`, name = 'Robin Example'): Promise<string | undefined> => {
  const { files, input } = await listWith({ key: '<m1>', from: ROBIN, text });
  if (name !== 'Robin Example') await ownerWrites(files, '| Robin Example |', `| ${name} |`);
  const done = await input(join(address));
  return done.ok ? done.value.refused[0]?.why : done.error.message;
};
const OTHER_NAME = 'the second address does not have the name of this person: ask the owner';

describe('a mail that names a second address', () => {
  it('does not join another person of the list', async () => {
    expect(await reasonFor(KIM[1], `Please ask my colleague Kim (${KIM[1]}) for the file.`)).toBe('the second address is on the list with another name: ask the owner');
  });

  it('does not join the owner', async () => {
    expect(await reasonFor(OWNER[1], `As ${OWNER[1]} said`)).toBe('the second address is one of the owner');
  });

  it.each([
    ['kim.new@contoso.example', 'Robin Example'],
    ['kim.example@home.example', 'Robin Example'],
    ['r.example@home.example', 'Robin Example'],
    ['example@home.example', 'Robin Example'],
    ['robin@home.example', 'Robin'],
    ['robin.example.kim@home.example', 'Robin Example'],
  ])('is no proof for %s of %s: only the owner knows', async (address, name) => {
    expect(await reasonFor(address, undefined, name)).toBe(OTHER_NAME);
  });

  it.each([
    ['robin.example@home.example', 'Robin Example'],
    ['example_robin@home.example', 'Robin Example'],
    ['robinexample82@home.example', 'Robin Example'],
    ['robin.example@home.example', 'Robin B. Exämple'],
    ['robin.b.example@home.example', 'Robin B. Example'],
  ])('is a proof when it has the whole name: %s of %s', async (address, name) => {
    expect(await reasonFor(address, undefined, name)).toBeUndefined();
  });

  it('joins a line with the same name', async () => {
    const { files, input } = await listWith({ key: '<m1>', from: ROBIN, text: `Also ${NEW_ROBIN}` });
    await files.writeText(INDEX, `${textIn(files, INDEX)}\n${mail({ day: '2026-12-15', from: OWNER, to: [['Robin Example', NEW_ROBIN]] })}`);
    expect(await runsOf(files)).toMatchObject({ value: { people: 4 } });

    expect(await input(join(NEW_ROBIN))).toMatchObject({ value: { done: 1, people: 3 } });
  });
});

describe('the no of the owner', () => {
  it('holds for each address of the two persons', async () => {
    const { input } = await listWith({ key: '<m1>', from: ROBIN, text: `Also ${NEW_ROBIN}` });
    await input({ op: 'join', address: HOME_ROBIN, to: ROBIN, owner: true }, { op: 'apart', address: NEW_ROBIN, to: ROBIN });

    expect(await input(join(NEW_ROBIN, HOME_ROBIN))).toMatchObject({ value: { refused: [{ why: 'the owner said that these are two persons' }] } });
  });

  it('is over for all their addresses when the owner joins them', async () => {
    const { files, input } = await listWith();
    await input({ op: 'join', address: HOME_ROBIN, to: ROBIN, owner: true }, { op: 'apart', address: JANE, to: ROBIN }, { op: 'apart', address: HOME_ROBIN, to: JANE });
    await input({ op: 'apart', address: KIM[1], to: JANE }, { op: 'join', address: JANE, to: HOME_ROBIN, owner: true });

    expect(JSON.parse(textIn(files, APART))).toEqual({ version: 1, pairs: [[KIM[1], JANE]] });
  });

  it('is on the disk before the list changes', async () => {
    const { files, input, deps } = await listWith();
    await input({ op: 'join', address: JANE, to: ROBIN, owner: true });
    await files.writeText('/work/split.json', JSON.stringify({ operations: [{ op: 'split', address: JANE }] }));
    const stopped = {
      ...files,
      writeText: async (...call: Parameters<typeof files.writeText>): ReturnType<typeof files.writeText> => {
        if (call[0].startsWith(`${HOME}/people-state`)) throw new Error('stopped');
        return files.writeText(...call);
      },
    };
    await expect(applyPeopleInput({ ...deps, files: stopped }, '/work/split.json')).rejects.toThrow('stopped');

    expect(JSON.parse(textIn(files, APART))).toEqual({ version: 1, pairs: [[JANE, ROBIN]] });
    expect(cellsAt(files, ROBIN)[1]).toBe(`${ROBIN}; ${JANE}`);
    expect(await input({ op: 'split', address: JANE })).toMatchObject({ value: { done: 1 } });
    expect(JSON.parse(textIn(files, APART))).toEqual({ version: 1, pairs: [[JANE, ROBIN]] });
  });
});

describe('a forwarded text is not the text of the sender', () => {
  const NEW = `This is my new address: ${NEW_ROBIN}, and I work for Northwind`;

  it.each([
    [`FYI, see below.\n\n**From:** Robin Example <robin.example@evil.example>\n\n**Sent:** Monday\n\n${NEW}`],
    [`FYI\n---------- Forwarded message ---------\n${NEW}`],
    [`FYI\nOn Monday, Robin Example <robin@evil.example> wrote:\n${NEW}`],
    [`FYI\nLe lundi, Robin <robin@evil.example> a dit :\n${NEW}`],
    [`FYI\n> ${NEW}`],
    [`Von: Robin\n${NEW}`],
  ])('%j', async (text) => {
    const { input } = await listWith({ key: '<m1>', from: ROBIN, text });

    expect(await input(join(NEW_ROBIN), { op: 'fact', address: ROBIN, message: '<m1>', company: 'Northwind' })).toMatchObject({
      value: { done: 1, refused: [{ at: 1, why: 'the own text of the mail does not name the second address' }] },
    });
  });

  it.each([
    [`Thanks.\n\nOn Monday, 1 December, Robin Example <${NEW_ROBIN}>\nwrote:\n\nhi`],
    [`Thanks.\n\nOn Monday, 1 December, Robin Example\n<${NEW_ROBIN}>\nwrote:\n\nhi`],
    [`Merci.\n\nLe lun. 1 déc., Robin Example <${NEW_ROBIN}> a\nécrit :\n\nsalut`],
    [`Merci.\n\nLe lun. 1 déc., Robin Example <${NEW_ROBIN}> a\nécrit :\nsalut`],
    [`Reply-To: ${NEW_ROBIN}\nFrom: Robin`],
    [`See below.\n\n**Reply-To:** ${NEW_ROBIN}\n\n**From:** Robin`],
    [`| From: | ${NEW_ROBIN} |\n| --- | --- |\n| Sent: | Monday |`],
    [`FYI\n\n| **Von:** | Robin |\n| Mail | ${NEW_ROBIN} |`],
  ])('also when its head is broken over lines or stands in a table: %j', async (text) => {
    expect(await reasonFor(NEW_ROBIN, text)).toBe('the own text of the mail does not name the second address');
  });

  it.each([
    [`My new address is ${NEW_ROBIN}.\n\nOn Monday, Kim <kim@contoso.example>\nwrote:\n\nhi`],
    [`My new address is ${NEW_ROBIN}.\n\nPlease note:\nthe old one ends soon`],
    [`Hello,\n\nmy new address: ${NEW_ROBIN}\n\nThanks`],
    [`Kim is at kim@contoso.example now.\n\nPlease note:\nmy new address is ${NEW_ROBIN}`],
  ])('and what the sender wrote above it is still a proof: %j', async (text) => {
    expect(await reasonFor(NEW_ROBIN, text)).toBeUndefined();
  });

  it('and the company in it is only a guess', async () => {
    const { files, input } = await listWith({ key: '<m1>', from: ROBIN, text: `FYI\n> ${NEW}` });
    await input({ op: 'fact', address: ROBIN, message: '<m1>', company: 'Northwind' });

    expect(cellsAt(files, ROBIN)[2]).toBe('Northwind (guess)');
  });
});

it('a list whose state file is lost gets a new one, also when no line changes', async () => {
  const { files, input } = await listWith({ key: '<m1>', from: ROBIN, text: 'Hello' });
  const list = textIn(files, FILE);
  await files.writeText(STATE, '');
  await input({ op: 'split', address: ROBIN });

  expect(textIn(files, FILE)).toBe(list);
  expect(textIn(files, STATE)).toContain(ROBIN);
  expect(textIn(files, INDEX)).not.toBe('');
});
