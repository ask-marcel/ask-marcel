import { describe, expect, it } from 'bun:test';
import type { ProcessMark } from '../domain/process-start.ts';
import type { Line, Seed } from '../test-helpers/write-office.ts';
import { ID, LINES, LOCK, NOW, OTHER, OTHER_ID, OWN, applyOn, batchAt, batchText, busyWith, depsOf, lockOf, locksOf, officeWith } from '../test-helpers/write-office.ts';
import { createApplyAlone } from './one-write.ts';
import type { WriteApply } from './write-apply.ts';
import { createWriteApply } from './write-apply.ts';

const TWENTY_MINUTES_AGO = '2026-12-17T09:10:00.000Z';

describe('does the start that a lock names still work?', () => {
  const HERE = 'computer a';
  const START: ProcessMark = { process: '2026-12-17T09:00:00.000Z', where: HERE };
  const LATER: ProcessMark = { process: '2026-12-17T09:25:00.000Z', where: HERE };
  const ELSEWHERE: ProcessMark = { ...START, where: 'computer b' };
  const savedAt = (at: string): string => batchText(OTHER_ID, LINES, { pid: OTHER, at });

  it.each<[string, Seed, Line, string]>([
    ['its process runs since the same time, also after a long run', { here: HERE, starts: { [OTHER]: START } }, { ...START, at: TWENTY_MINUTES_AGO }, savedAt(TWENTY_MINUTES_AGO)],
    ['its process runs, the start of it is not known, and the lock is new', {}, {}, savedAt(TWENTY_MINUTES_AGO)],
    ['its process runs, the start of it is not known, and the batch was saved a moment ago', {}, { at: TWENTY_MINUTES_AGO }, savedAt(NOW)],
    ['it is on another computer, and the lock is new', { running: [], here: HERE }, { ...ELSEWHERE }, savedAt(TWENTY_MINUTES_AGO)],
    ['it is on another computer, and the batch was saved a moment ago', { running: [], here: HERE }, { ...ELSEWHERE, at: TWENTY_MINUTES_AGO }, savedAt(NOW)],
  ])('yes: %s', async (_, seed, fields, other) => {
    const office = officeWith({ ...seed, texts: { [LOCK]: lockOf({ ...fields, batch: OTHER_ID }), [batchAt(OTHER_ID)]: other } });

    const done = await applyOn(office)(ID, []);

    expect(done).toEqual(busyWith('writeApply', OTHER_ID, OTHER) as typeof done);
    expect([office.writes, locksOf(office)]).toEqual([[], [LOCK]]);
  });

  it.each<[string, Seed, Line, string]>([
    ['its process is gone', { running: [OWN] }, {}, savedAt(NOW)],
    ['its process is gone in this place', { running: [OWN], here: HERE }, { ...START }, savedAt(NOW)],
    ['another program has its process id now', { here: HERE, starts: { [OTHER]: LATER } }, { ...START }, savedAt(NOW)],
    ['the start of the process is not known, and nothing was saved for 15 minutes', {}, { at: TWENTY_MINUTES_AGO }, savedAt(TWENTY_MINUTES_AGO)],
    ['it is on another computer, and nothing was saved for 15 minutes', { here: HERE }, { ...ELSEWHERE, at: TWENTY_MINUTES_AGO }, savedAt(TWENTY_MINUTES_AGO)],
    ['it is on another computer, and its batch is closed', { here: HERE }, { ...ELSEWHERE, at: TWENTY_MINUTES_AGO }, batchText(OTHER_ID, LINES)],
    ['it is on another computer, and its batch cannot be read', { here: HERE }, { ...ELSEWHERE, at: TWENTY_MINUTES_AGO }, 'no batch'],
  ])('no: %s', async (_, seed, fields, other) => {
    const office = officeWith({ ...seed, texts: { [LOCK]: lockOf({ ...fields, batch: OTHER_ID }), [batchAt(OTHER_ID)]: other } });

    expect(await applyOn(office)(ID, [])).toMatchObject({ ok: true, value: { counts: { done: 2 } } });
    expect(locksOf(office)).toEqual([]);
  });

  it('the lock names the process with its start and its place, and the batch', async () => {
    const texts: Array<string | undefined> = [];
    const office = officeWith({ here: HERE, starts: { [OWN]: START } });
    const apply: WriteApply = async (id, without) => {
      texts.push(office.disk.texts.get(LOCK));
      return createWriteApply(depsOf(office, OWN))(id, without);
    };

    await createApplyAlone(depsOf(office, OWN), apply)(ID, []);

    expect(texts.map((text) => JSON.parse(String(text)))).toEqual([{ pid: OWN, at: NOW, batch: ID, ...START }]);
  });
});
