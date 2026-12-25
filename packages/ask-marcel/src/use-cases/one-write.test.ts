import { describe, expect, it } from 'bun:test';
import {
  DONE_LINES,
  DRAFTS,
  ID,
  LINES,
  LOCK,
  NOW,
  OTHER,
  OTHER_ID,
  OWN,
  applyOn,
  batchAt,
  batchText,
  busyWith,
  draftOf,
  lockOf,
  locksOf,
  officeWith,
  undoOn,
} from '../test-helpers/write-office.ts';

describe('two starts at the same moment', () => {
  it('write each line of the batch one time, and the second start says that the batch is worked on', async () => {
    const office = officeWith();

    const [first, second] = await Promise.all([applyOn(office)(ID, []), applyOn(office, OTHER)(ID, [])]);

    expect(office.writes).toEqual(DRAFTS);
    expect(first).toMatchObject({ ok: true, value: { counts: { done: 2 } } });
    expect(office.disk.waits).toEqual([]);
    expect(second).toEqual(busyWith('writeApply', ID, OWN) as typeof second);
    expect(locksOf(office)).toEqual([]);
  });

  it('an undo does not start while the apply of the same batch runs', async () => {
    const office = officeWith({ texts: { [batchAt(ID)]: batchText(ID, [{ ...DONE_LINES[0] }, draftOf(2)]) } });

    const [, undone] = await Promise.all([applyOn(office)(ID, []), undoOn(office, OTHER)(ID, [], true)]);

    expect(office.writes).toEqual([DRAFTS[1]]);
    expect(undone).toEqual(busyWith('writeUndo', ID, OWN) as typeof undone);
  });

  it('two batches with the same line: the second one is refused, and in its next start the line is a repeat', async () => {
    const office = officeWith({ texts: { [batchAt(OTHER_ID)]: batchText(OTHER_ID, LINES) } });

    const [, second] = await Promise.all([applyOn(office)(ID, []), applyOn(office, OTHER)(OTHER_ID, [])]);
    expect(second).toEqual(busyWith('writeApply', ID, OWN) as typeof second);
    const again = await applyOn(office, OTHER)(OTHER_ID, []);

    expect(office.writes).toEqual(DRAFTS);
    expect(again).toMatchObject({ ok: true, value: { counts: { refused: 2 } } });
  });

  it('the lines that the owner names go through: those of --without stay out, and only those of --lines are undone', async () => {
    const [half, undone] = [officeWith(), officeWith({ texts: { [batchAt(ID)]: batchText(ID, DONE_LINES) } })];

    await applyOn(half)(ID, [1]);
    await undoOn(undone)(ID, [1], true);

    expect([half.writes, undone.writes]).toEqual([[DRAFTS[1]], ['undo run-1']]);
  });

  it('the dry run of an undo changes nothing, so it needs no lock', async () => {
    const office = officeWith({ texts: { [batchAt(ID)]: batchText(ID, DONE_LINES), [LOCK]: lockOf() } });

    expect(await undoOn(office)(ID, [], false)).toMatchObject({ ok: true, value: { applied: false } });
    expect([office.writes, locksOf(office)]).toEqual([[], [LOCK]]);
  });
});

describe('the next start after a start that was killed', () => {
  it('goes on at once: a line that is done stays done, the line in the middle is unknown, and only the open one is written', async () => {
    const lines = [{ ...DONE_LINES[0] }, { ...draftOf(2), state: 'started' }, draftOf(3)];
    const texts = { [batchAt(ID)]: batchText(ID, lines, { pid: OTHER, at: NOW }), [LOCK]: lockOf() };
    const office = officeWith({ running: [OWN], texts });

    expect(await applyOn(office)(ID, [])).toMatchObject({ ok: true, value: { counts: { done: 2, unknown: 1 } } });
    expect(office.writes).toEqual(['create-calendar-draft --subject=Prep-3']);
    expect([office.disk.waits, locksOf(office)]).toEqual([[], []]);
  });

  it('a lock with no text yet says to try again later, and names no process', async () => {
    const office = officeWith({ texts: { [LOCK]: '' }, changedAt: { [LOCK]: NOW } });

    const done = await undoOn(office)(ID, [], true);

    const message = 'another write apply or write undo starts or ends now. Nothing is written. Start the same command again in ten minutes';
    expect(done).toEqual({ ok: false, error: { step: 'writeUndo', cause: 'busy', message } });
    expect([office.writes, office.disk.waits, locksOf(office)]).toEqual([[], [500, 500, 500], [LOCK]]);
  });
});

describe('a lock that cannot be made', () => {
  it('stops the start before each write, with the cause', async () => {
    const office = officeWith({ fail: { claim: LOCK } });

    const done = await applyOn(office)(ID, []);

    expect(done).toEqual({ ok: false, error: { step: 'writeApply', cause: 'failed', message: `cannot make ${LOCK}: failed ${LOCK}. Nothing is written` } });
    expect(office.writes).toEqual([]);
  });

  it('a workspace that is not there has no batch', async () => {
    const office = officeWith();
    office.disk.texts.clear();

    const done = await undoOn(office)(ID, [], true);

    expect(done).toEqual({ ok: false, error: { step: 'writeUndo', cause: 'not-found', message: `no batch ${ID}: run write plan first` } });
  });
});
