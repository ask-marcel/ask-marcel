import { describe, expect, it } from 'bun:test';
import { data, lineOf, runWith, user } from '../test-helpers/directory-world.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { INDEX, KIM, mail, OWNER, ROBIN_MAIL, runsOf } from '../test-helpers/mail-lines.ts';
import { APART, cellsAt, JANE, listWith, NEW_ROBIN, OPS, ownerWrites, ROBIN } from '../test-helpers/people-ops-world.ts';
import { FILE, STATE, textIn } from '../test-helpers/table-world.ts';
import { applyPeopleInput } from './people-input.ts';

const FACT = { op: 'fact', address: ROBIN, message: '<m1>', role: 'supplier' };
const FROM_ROBIN = { key: '<m1>', from: ROBIN, text: `Also ${JANE}, and ${NEW_ROBIN}` };
const KIM_ADDRESS = KIM[1];

describe('the domain of an address', () => {
  const FREE = 'gmail googlemail outlook hotmail live msn yahoo icloud me mac gmx web aol proton protonmail mail zoho yandex qq 163 126 orange free wanadoo laposte'.split(' ');

  it.each(FREE)('%s is free for everybody: it shows no company', async (name) => {
    const address = `robin@${name}.example`;
    const { files, input } = await listWith({ key: '<m1>', from: address, text: `Robin, ${name}` });
    await ownerWrites(files, ROBIN, address);
    await input({ op: 'fact', address, message: '<m1>', company: name });

    expect(cellsAt(files, address)[2]).toBe(`${name} (guess)`);
  });

  it.each(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu'])('%s before the last part is an ending', async (level) => {
    const address = `robin@northwind.${level}.example`;
    const { files, input } = await listWith({ key: '<m1>', from: address, text: 'Northwind' });
    await ownerWrites(files, ROBIN, address);
    await input({ op: 'fact', address, message: '<m1>', company: 'Northwind' });

    expect(cellsAt(files, address)[2]).toBe('Northwind');
  });

  it('with only an ending of two levels has that name', async () => {
    const address = 'robin@com.example';
    const { files, input } = await listWith({ key: '<m1>', from: address, text: 'Com' });
    await ownerWrites(files, ROBIN, address);
    await input({ op: 'fact', address, message: '<m1>', company: 'Com' });

    expect(cellsAt(files, address)[2]).toBe('Com');
  });
});

describe('the source of a line', () => {
  it('stays "Microsoft 365" when a mail adds a fact', async () => {
    const { files, input } = await listWith({ key: '<m1>', from: KIM_ADDRESS, text: 'Hello' });
    await runWith(files, { [lineOf(KIM_ADDRESS)]: data(user('k', 'Kim Sample', { jobTitle: 'Buyer' })) }, '2026-12-18T08:00:00Z');
    await input({ ...FACT, address: KIM_ADDRESS, about: 'paper' });

    expect(cellsAt(files, KIM_ADDRESS).slice(3)).toEqual(['supplier (guess)', 'Buyer', '', 'paper', 'Microsoft 365', 'guess']);
  });

  it('a mail with no id of the internet is known by the id of Microsoft', async () => {
    const { files, input } = await listWith(FROM_ROBIN);
    await files.writeText(INDEX, textIn(files, INDEX).replace('"internet_message_id":"<m1>"', '"internet_message_id":null'));

    expect(await input({ ...FACT, message: 'id-0' })).toMatchObject({ value: { done: 1 } });
  });

  it('a mail with no address of the sender shows nothing', async () => {
    const { files, input } = await listWith(FROM_ROBIN);
    await files.writeText(INDEX, textIn(files, INDEX).replace(`"from_email":"${ROBIN}","folder_role":"inbox"`, '"from_email":7,"folder_role":"inbox"'));

    expect(await input(FACT)).toMatchObject({ value: { refused: [{ why: 'the mail is not from this address' }] } });
  });
});

const rowsOf = (state: string): ReadonlyArray<unknown> => (JSON.parse(state) as { readonly book: { readonly rows: ReadonlyArray<unknown> } }).book.rows;

describe('what the program remembers after a join and a split', () => {
  it('a joined person has the addresses of the two lines, and the newest contact', async () => {
    const { files, input } = await listWith(FROM_ROBIN);
    await files.writeText(INDEX, `${textIn(files, INDEX)}\n${mail({ day: '2026-12-15', from: OWNER, to: [['Jane Doe', JANE]] })}`);
    await runsOf(files);
    await input({ op: 'join', address: JANE, to: ROBIN, owner: true }, { op: 'join', address: NEW_ROBIN, to: JANE, message: '<m1>' });

    expect(rowsOf(textIn(files, STATE))).toMatchObject([{}, { keys: [ROBIN, JANE, NEW_ROBIN], last: '2026-12-15' }]);
    await input({ op: 'split', address: JANE });
    expect(rowsOf(textIn(files, STATE))).toMatchObject([{}, { keys: [ROBIN, NEW_ROBIN], last: '2026-12-15' }, { keys: [JANE], last: '2026-12-15' }]);
    expect(cellsAt(files, ROBIN)[1]).toBe(`${ROBIN}; ${NEW_ROBIN}`);
    expect(JSON.parse(textIn(files, APART))).toEqual({
      version: 1,
      pairs: [
        [JANE, ROBIN],
        [JANE, NEW_ROBIN],
      ],
    });
  });

  it('a line of the owner with no contact yet has no day, joined or split', async () => {
    const { files, input } = await listWith();
    await files.writeText(FILE, `${textIn(files, FILE)}|  | Ann | ann@fabrikam.example |  |  |  |  |  |  |  |\n`);
    await input({ op: 'join', address: 'ann.b@fabrikam.example', to: 'ann@fabrikam.example', owner: true });

    expect(rowsOf(textIn(files, STATE)).at(-1)).not.toHaveProperty('last');
  });

  it('the no for two persons says nothing about the others', async () => {
    const { files, input } = await listWith(FROM_ROBIN);
    await input({ op: 'apart', address: JANE, to: KIM_ADDRESS }, { op: 'apart', address: KIM_ADDRESS, to: ROBIN });

    expect(await input({ op: 'join', address: JANE, to: ROBIN, owner: true })).toMatchObject({ value: { people: 2, done: 1 } });
    expect(JSON.parse(textIn(files, APART))).toMatchObject({
      pairs: [
        [JANE, KIM_ADDRESS],
        [KIM_ADDRESS, ROBIN],
      ],
    });
  });

  it('two persons that the owner keeps apart stay so with a second address', async () => {
    const { files, input } = await listWith(FROM_ROBIN);
    await ownerWrites(files, 'Jane Doe', ROBIN_MAIL[0]);
    await input({ op: 'join', address: NEW_ROBIN, to: ROBIN, message: '<m1>' }, { op: 'apart', address: JANE, to: ROBIN });

    expect(await runsOf(files)).toMatchObject({ value: { sameName: [] } });
  });
});

describe('a fact belongs to the address of its mail', () => {
  const FROM_NEW = { key: '<m2>', from: NEW_ROBIN, text: 'Hello' };
  const JOIN = { op: 'join', address: NEW_ROBIN, to: ROBIN, message: '<m1>' };

  it('and goes out when the owner puts another address in the line, but the word of the owner stays', async () => {
    const { files, input } = await listWith(FROM_ROBIN);
    await input({ ...FACT, about: 'paper' }, { op: 'confirm', address: ROBIN, role: 'client' });
    await files.writeText(FILE, textIn(files, FILE).replace(ROBIN, 'ann@fabrikam.example'));
    await input({ op: 'split', address: JANE });

    expect(cellsAt(files, 'ann@fabrikam.example').slice(2)).toEqual(['', 'client', '', '', '', 'mail', 'you']);
  });

  it('and goes out when a split takes that address away', async () => {
    const { files, input } = await listWith(FROM_ROBIN, FROM_NEW);
    await input(JOIN, { ...FACT, address: NEW_ROBIN, message: '<m2>' });
    expect(cellsAt(files, `${ROBIN}; ${NEW_ROBIN}`)[3]).toBe('supplier (guess)');
    await input({ op: 'split', address: NEW_ROBIN });

    expect(cellsAt(files, ROBIN).slice(2)).toEqual(['', '', '', '', '', 'mail', 'yes']);
  });

  it('and stays when a split takes the other address away, also after a join', async () => {
    const { files, input } = await listWith(FROM_ROBIN, FROM_NEW);
    await input(FACT, JOIN, { op: 'split', address: NEW_ROBIN });

    expect(cellsAt(files, ROBIN)[3]).toBe('supplier (guess)');
  });

  it('and a join takes the facts of the two addresses', async () => {
    const { files, input } = await listWith(FROM_ROBIN, { ...FROM_NEW, key: '<m3>', from: JANE });
    await input({ op: 'fact', address: JANE, message: '<m3>', about: 'paper' }, { op: 'join', address: JANE, to: ROBIN, owner: true });
    expect(cellsAt(files, `${ROBIN}; ${JANE}`)[6]).toBe('paper');
    await input({ op: 'split', address: JANE });

    expect(cellsAt(files, ROBIN)[6]).toBe('');
  });
});

describe('a step that fails', () => {
  it('says how many operations are done, and names no person in the log', async () => {
    const { input, deps } = await listWith(FROM_ROBIN);

    expect(await input(FACT, { op: 'split', address: ROBIN })).toMatchObject({ value: { file: FILE, people: 3, done: 1 } });
    expect(deps.logger.calls).toEqual([{ level: 'info', event: 'people.changed', meta: { people: 3, done: 1, refused: 1 } }]);
  });

  it.each([
    [OPS, undefined],
    [INDEX, 'cannot read the mail that shows a fact: '],
    [APART, undefined],
    [FILE, undefined],
  ])('stops when %s cannot be read, and changes nothing', async (path, before = '') => {
    const { files, deps } = await listWith(FROM_ROBIN);
    const texts = { ...files.written, [OPS]: JSON.stringify({ operations: [FACT] }) };
    const broken = createFilesFake({ texts, failReadAt: [path] });
    const result = await applyPeopleInput({ ...deps, files: broken }, OPS);

    expect(result).toMatchObject({ ok: false, error: { step: 'people', cause: 'read-failed' } });
    expect(result.ok ? '' : result.error.message).toStartWith(before);
    expect(result.ok ? '' : result.error.message).toContain(path);
    expect(broken.written).toEqual({});
  });

  it('needs no mail index for the word of the owner', async () => {
    const { files, deps } = await listWith();
    const operations = [
      { op: 'confirm', address: ROBIN, role: 'client' },
      { op: 'join', address: JANE, to: ROBIN, owner: true },
    ];
    const broken = createFilesFake({ texts: { ...files.written, [OPS]: JSON.stringify({ operations }) }, failReadAt: [INDEX] });

    expect(await applyPeopleInput({ ...deps, files: broken }, OPS)).toMatchObject({ value: { done: 2 } });
  });

  it('changes nothing when the no of a split cannot be written', async () => {
    const { files, input, deps } = await listWith();
    await input({ op: 'join', address: JANE, to: ROBIN, owner: true });
    const texts = { ...files.written, [OPS]: JSON.stringify({ operations: [{ op: 'split', address: JANE }] }) };
    const broken = createFilesFake({ texts, failWriteAt: [APART] });

    expect(await applyPeopleInput({ ...deps, files: broken }, OPS)).toMatchObject({ ok: false, error: { cause: 'write-failed', message: `cannot write ${APART}` } });
    expect(broken.written).not.toHaveProperty([FILE]);
  });

  it('says that the list is changed when only an old no of the owner stays', async () => {
    const { files, input, deps } = await listWith();
    await input({ op: 'apart', address: JANE, to: ROBIN });
    const texts = { ...files.written, [OPS]: JSON.stringify({ operations: [{ op: 'join', address: JANE, to: ROBIN, owner: true }] }) };
    const broken = createFilesFake({ texts, failWriteAt: [APART] });
    const message = `The list is changed, but ${APART} still has an old "no" of the owner: cannot write ${APART}`;

    expect(await applyPeopleInput({ ...deps, files: broken }, OPS)).toEqual({ ok: false, error: { step: 'people', cause: 'write-failed', message } });
    expect(cellsAt(broken, ROBIN)[1]).toBe(`${ROBIN}; ${JANE}`);
    const mended = createFilesFake({ texts: { ...texts, ...broken.written } });
    expect(await applyPeopleInput({ ...deps, files: mended }, OPS)).toMatchObject({ ok: true, value: { done: 1 } });
    expect(JSON.parse(textIn(mended, APART))).toEqual({ version: 1, pairs: [] });
  });

  it('says so when the no of the owner cannot be written', async () => {
    const { files, deps } = await listWith();
    const texts = { ...files.written, [OPS]: JSON.stringify({ operations: [{ op: 'apart', address: JANE, to: ROBIN }] }) };

    expect(await applyPeopleInput({ ...deps, files: createFilesFake({ texts, failWriteAt: [APART] }) }, OPS)).toMatchObject({
      ok: false,
      error: { step: 'people', cause: 'write-failed', message: `cannot write ${APART}` },
    });
  });

  it.each([
    ['{', 'it is not a file of this version'],
    [`{"version":1,"pairs":[["${JANE}","${ROBIN}"],["a"]]}`, 'a pair is not two addresses'],
  ])('names the file of the no of the owner when it is not in order: %s', async (text, why) => {
    const { files, input } = await listWith(FROM_ROBIN);
    await files.writeText(APART, text);

    expect(await input(FACT)).toMatchObject({ error: { cause: 'invalid-state', message: `cannot read ${APART}: ${why}. Nothing is changed` } });
  });
});
