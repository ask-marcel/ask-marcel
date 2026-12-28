import { describe, expect, it } from 'bun:test';
import { runsOf } from '../test-helpers/mail-lines.ts';
import { APART, cellsAt, JANE, listWith, OPS, ownerWrites, ROBIN } from '../test-helpers/people-ops-world.ts';
import { FILE, textIn } from '../test-helpers/table-world.ts';

const fact = (more: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> => ({ op: 'fact', address: ROBIN, message: '<m1>', ...more });
const SIGNED = { key: '<m1>', from: ROBIN, text: 'The invoice is here.\n\nRobin Example\nNorthwind Traders Ltd' };

describe('a company that a mail shows', () => {
  it.each([
    ['the signature and the domain say it', ROBIN, 'Robin\nNorthwind Traders Ltd', 'Northwind Traders Ltd', 'Northwind Traders Ltd', 'yes'],
    ['only the signature says it', JANE, 'Jane, Fabrikam', 'Fabrikam', 'Fabrikam (guess)', 'guess'],
    ['only the domain says it', ROBIN, 'Thank you', 'Northwind', 'Northwind (guess)', 'guess'],
    ['the domain has all the words of the name', JANE, 'Jane Doe, Contoso Parts SA', 'Contoso Parts SA', 'Contoso Parts SA', 'yes'],
    ['the signature has other accents and signs', ROBIN, 'NÖRTHWIND - Traders', 'Northwind Traders', 'Northwind Traders', 'yes'],
  ])('%s', async (_name, from, text, company, cell, sure) => {
    const { files, input } = await listWith({ key: '<m1>', from, text });

    expect(await input(fact({ address: from, company }))).toMatchObject({ ok: true, value: { people: 3, done: 1, refused: [] } });
    const cells = cellsAt(files, from);
    expect([cells[2], cells[7], cells[8]]).toEqual([cell, 'mail 2026-12-11', sure]);
  });

  it.each([
    ['a part of a word of the company', 'robin@north.example'],
    ['a name that everybody can put before the own domain', 'robin@northwind.attack.example'],
    ['a name with more words', 'robin@northwind-pay.example'],
    ['a free domain', 'robin@gmail.example'],
    ['a second level alone', 'robin@northwind.fabrikam.co.example'],
  ])('is only a guess when the domain is %s', async (_name, address) => {
    const { files, input } = await listWith({ key: '<m1>', from: address, text: 'Northwind Gmail' });
    await ownerWrites(files, ROBIN, address);
    await input(fact({ address, company: address.includes('gmail') ? 'Gmail' : 'Northwind' }));

    expect(cellsAt(files, address)[2]).toEndWith(' (guess)');
  });

  it('is found before an ending of two levels', async () => {
    const address = 'robin@northwind.co.example';
    const { files, input } = await listWith({ key: '<m1>', from: address, text: 'Northwind' });
    await ownerWrites(files, ROBIN, address);
    await input(fact({ address, company: 'Northwind' }));

    expect(cellsAt(files, address)[2]).toBe('Northwind');
  });

  it('that is sure does not become a guess again', async () => {
    const { files, input } = await listWith(SIGNED, { key: '<m2>', from: ROBIN, text: 'Now at Fabrikam' });
    await input(fact({ company: 'Northwind' }), fact({ message: '<m2>', company: 'Fabrikam', about: 'paper' }));

    expect(cellsAt(files, ROBIN).slice(2, 4)).toEqual(['Northwind', '']);
    expect(cellsAt(files, ROBIN)[6]).toBe('paper');
  });

  it('a better mail makes a guess sure', async () => {
    const { files, input } = await listWith({ key: '<m0>', from: ROBIN, text: 'Hello' }, SIGNED);
    await input(fact({ message: '<m0>', company: 'Northwind' }), fact({ company: 'Northwind Traders' }));

    expect(cellsAt(files, ROBIN)[2]).toBe('Northwind Traders');
  });
});

describe('a role that a mail shows', () => {
  it('is always a guess, and stays a guess after the next count, also when the owner wrote another cell', async () => {
    const { files, input } = await listWith(SIGNED);
    await input(fact({ role: 'supplier (guess)', about: 'paper' }));
    await ownerWrites(files, '| paper |', '| the paper of 2027 |');
    await runsOf(files);

    expect(cellsAt(files, ROBIN)).toEqual(['Robin Example', ROBIN, '', 'supplier (guess)', '', '', 'the paper of 2027', 'mail 2026-12-11', 'guess']);
  });

  it('is a fact when the owner says it, and no mail changes it then', async () => {
    const { files, input } = await listWith(SIGNED);
    await input(fact({ role: 'supplier' }), { op: 'confirm', address: ROBIN, role: 'client' }, fact({ role: 'supplier' }));
    await runsOf(files, '2027-06-01T08:00:00Z');

    expect(cellsAt(files, ROBIN)[3]).toBe('client');
    expect(cellsAt(files, ROBIN)[8]).toBe('you');
  });

  it('the owner can say the text that is there already: it is confirmed', async () => {
    const { files, input } = await listWith(SIGNED);
    await input(fact({ company: 'Northwind' }), { op: 'confirm', address: ROBIN, company: 'Northwind' });

    expect(cellsAt(files, ROBIN)[8]).toBe('you');
  });

  it('a word that the owner wrote in the file changes only there', async () => {
    const { files, input } = await listWith(SIGNED);
    await ownerWrites(files, `${ROBIN} |  |  |`, `${ROBIN} |  | partner |`);

    expect(await input({ op: 'confirm', address: ROBIN, role: 'client' }, { op: 'confirm', address: ROBIN, role: 'partner' })).toMatchObject({
      value: { done: 1, refused: [{ at: 1, why: 'the owner wrote Role in the file: only the owner changes it there' }] },
    });
    expect(cellsAt(files, ROBIN)[3]).toBe('partner');
  });
});

describe('a fact that is refused', () => {
  it.each([
    ['the mail is of another person', { key: '<m1>', from: JANE, text: 'Northwind' }, {}, 'the mail is not from this address'],
    ['only the name of the sender says it', { key: '<m1>', from: 'x@attack.example', name: ROBIN, text: 'Northwind' }, {}, 'the mail is not from this address'],
    ['the copy has no such mail', { ...SIGNED, key: '<other>' }, {}, 'the copy has no such mail'],
    ['the owner sent the mail', { ...SIGNED, direction: 'sent' }, {}, 'the copy has no such mail'],
    ['the mail is junk', { ...SIGNED, role: 'junk' }, {}, 'the copy has no such mail'],
    ['nothing shows the company', SIGNED, { company: 'Fabrikam' }, 'neither the mail nor the address names this company'],
    ['the company has no letter', SIGNED, { company: '--' }, 'neither the mail nor the address names this company'],
    ['the person is not on the list', SIGNED, { address: 'nobody@northwind.example' }, 'the address is not on the list'],
  ])('%s', async (_name, sent, more, why) => {
    const { files, input } = await listWith(sent);
    const before = textIn(files, FILE);

    expect(await input(fact({ company: 'Northwind', ...more }))).toMatchObject({ value: { done: 0, refused: [{ at: 1, why }] } });
    expect(textIn(files, FILE)).toBe(before);
    expect(files.written[APART]).toBeUndefined();
  });

  it('does not stop the others', async () => {
    const { files, input } = await listWith(SIGNED);

    expect(await input({ op: 'confirm', address: 'no@contoso.example', role: 'client' }, fact({ role: 'supplier' }))).toMatchObject({
      value: { done: 1, refused: [{ at: 1, why: 'the address is not on the list' }] },
    });
    expect(cellsAt(files, ROBIN)[3]).toBe('supplier (guess)');
  });
});

describe('a file of operations that is not in order changes nothing', () => {
  const TO = 'to must be the other mail address';
  const PROOF = 'a join needs message (the key of the mail that shows it), or owner: true, not the two';

  it.each([
    [{ op: 'other', address: ROBIN }, 'op must be fact, confirm, join, apart, split or ignore'],
    ['text', 'op must be fact, confirm, join, apart, split or ignore'],
    [fact({ address: 'Robin' }), 'address must be one mail address'],
    [fact({ address: `${ROBIN}; ${JANE}` }), 'address must be one mail address'],
    [fact({}), 'company, role or about is needed'],
    [fact({ role: ' ' }), 'role must be a text of at most 40 letters'],
    [fact({ role: 'x'.repeat(41) }), 'role must be a text of at most 40 letters'],
    [fact({ company: 'x'.repeat(61) }), 'company must be a text of at most 60 letters'],
    [fact({ about: 'x'.repeat(121) }), 'about must be a text of at most 120 letters'],
    [fact({ role: 'client', message: 7 }), 'message must be the key of the mail that shows it'],
    [{ op: 'confirm', address: ROBIN }, 'company, role or about is needed'],
    [{ op: 'join', address: ROBIN, owner: true }, TO],
    [{ op: 'join', address: ROBIN, to: ROBIN, owner: true }, TO],
    [{ op: 'apart', address: ROBIN, to: 'x' }, TO],
    [{ op: 'join', address: ROBIN, to: JANE }, PROOF],
    [{ op: 'join', address: ROBIN, to: JANE, owner: true, message: '<m1>' }, PROOF],
  ])('%j', async (operation, why) => {
    const { files, input } = await listWith(SIGNED);
    const before = textIn(files, FILE);

    expect(await input(fact({ role: 'supplier' }), operation)).toEqual({ ok: false, error: { step: 'people', cause: 'invalid-operation', message: `operation 2: ${why}` } });
    expect(textIn(files, FILE)).toBe(before);
  });

  it.each(['no JSON', '{"operations":[]}', '{"operations":{}}'])('%s', async (text) => {
    const { files, input } = await listWith(SIGNED);
    const writeText = files.writeText;
    Object.assign(files, { writeText: async (path: string, given: string) => writeText(path, path === OPS ? text : given) });

    expect(await input()).toMatchObject({ ok: false, error: { cause: 'invalid-operation', message: 'the file must be {"operations": [...]} with one operation or more' } });
  });
});
