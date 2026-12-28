import { describe, expect, it } from 'bun:test';
import { INDEX, KIM, mail, OWNER, peopleIn, ROBIN_MAIL, runsOf } from '../test-helpers/mail-lines.ts';
import { cellsAt, listWith, ownerWrites, ROBIN } from '../test-helpers/people-ops-world.ts';

const NO_MAIL = { key: '<m1>', from: ROBIN, text: 'Hello' };

describe('the owner says that an address is no person', () => {
  it('the line leaves, and does not come back with a new mail', async () => {
    const { files, input } = await listWith(NO_MAIL);
    expect(await input({ op: 'ignore', address: ROBIN })).toMatchObject({ value: { done: 1, refused: [] } });
    expect(peopleIn(files)).not.toContain(ROBIN);
    await files.writeText(INDEX, mail({ day: '2026-12-16', from: OWNER, to: [ROBIN_MAIL, KIM] }));
    await runsOf(files, '2026-12-18T08:00:00Z');

    expect(peopleIn(files)).not.toContain(ROBIN);
  });

  it('an address that is not on the list yet never comes in', async () => {
    const { files, input } = await listWith(NO_MAIL);
    const desk = 'desk@contoso.example';
    expect(await input({ op: 'ignore', address: desk })).toMatchObject({ value: { done: 1 } });
    await files.writeText(INDEX, mail({ day: '2026-12-16', from: OWNER, to: [['Desk', desk], KIM] }));
    await runsOf(files, '2026-12-18T08:00:00Z');

    expect(peopleIn(files)).not.toContain(desk);
  });

  it('a line in which the owner wrote stays, and the answer says who can delete it', async () => {
    const { files, input } = await listWith(NO_MAIL);
    await input({ op: 'confirm', address: ROBIN, role: 'supplier' });

    expect(await input({ op: 'ignore', address: ROBIN })).toMatchObject({
      value: { done: 0, refused: [{ at: 1, why: 'the owner wrote in this line: only the owner deletes it, in the file' }] },
    });
    expect(cellsAt(files, ROBIN)[3]).toBe('supplier');
  });

  it('it comes back when the owner writes it in the file again', async () => {
    const { files, input } = await listWith(NO_MAIL);
    await input({ op: 'ignore', address: ROBIN });
    await ownerWrites(files, KIM[1], ROBIN);
    await runsOf(files, '2026-12-18T08:00:00Z');

    expect(peopleIn(files)).toContain(ROBIN);
  });

  it('a person with other addresses stays until the owner says what is meant', async () => {
    const { files, input } = await listWith(NO_MAIL);
    const desk = 'desk@northwind.example';
    await input({ op: 'join', address: desk, to: ROBIN, owner: true });
    const why = 'this person has other addresses too. Ask the owner: only this address (split, then ignore), or the person (ignore with person: true)';
    expect(await input({ op: 'ignore', address: desk })).toMatchObject({ value: { done: 0, refused: [{ at: 1, why }] } });
    expect(await input({ op: 'split', address: desk }, { op: 'ignore', address: desk })).toMatchObject({ value: { done: 2, refused: [] } });
    await files.writeText(INDEX, mail({ day: '2026-12-16', from: OWNER, to: [ROBIN_MAIL, ['Desk', desk], KIM] }));
    await runsOf(files, '2026-12-18T08:00:00Z');

    expect(peopleIn(files)).toContain(ROBIN);
    expect(peopleIn(files)).not.toContain(desk);
  });

  it('the person leaves with all addresses when the owner means the person', async () => {
    const { files, input } = await listWith(NO_MAIL);
    const desk = 'desk@northwind.example';
    await input({ op: 'join', address: desk, to: ROBIN, owner: true });
    expect(await input({ op: 'ignore', address: desk, person: true })).toMatchObject({ value: { done: 1, refused: [] } });
    await files.writeText(INDEX, mail({ day: '2026-12-16', from: OWNER, to: [ROBIN_MAIL, ['Desk', desk], KIM] }));
    await runsOf(files, '2026-12-18T08:00:00Z');

    expect(peopleIn(files)).toEqual([KIM[1], 'jane.doe@contoso-parts.example']);
  });
});
