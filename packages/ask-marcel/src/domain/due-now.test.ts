import { describe, expect, it } from 'bun:test';
import { itemOf } from '../test-helpers/page-world.ts';
import { dueNow, withDueNow, withUnreadItems } from './due-now.ts';

const [FRIDAY, SATURDAY, MONDAY, TUESDAY] = ['2026-12-04', '2026-12-05', '2026-12-07', '2026-12-08'];
const idsOn = (today: string, ...items: Parameters<typeof dueNow>[0]): ReadonlyArray<number> => dueNow(items, today).map(({ id }) => id);

describe('the open work that a new day brings', () => {
  it('is late, or due today or on the next working day, by its day or by its deadline', () => {
    const items = [
      itemOf(1, { due: MONDAY }),
      itemOf(2, { due: TUESDAY }),
      itemOf(3, { due: '2026-12-09' }),
      itemOf(4, { due: '2026-12-01' }),
      itemOf(5, { due: null }),
      itemOf(6, { due: '2026-12-20', deadline: TUESDAY }),
      itemOf(7, { due: null, deadline: '2026-12-03' }),
      itemOf(8, { due: '2026-12-20', deadline: null }),
      itemOf(9, { due: MONDAY, state: 'done' }),
    ];

    expect(idsOn(MONDAY, ...items)).toEqual([6, 7, 1, 2, 4]);
  });

  it('on a Friday and on a Saturday, Monday is the next working day', () => {
    const [monday, tuesday] = [itemOf(1, { due: MONDAY }), itemOf(2, { due: TUESDAY })];

    expect([FRIDAY, SATURDAY, '2026-12-06', '2026-12-03'].map((day) => idsOn(day, monday, tuesday))).toEqual([[1], [1], [1], []]);
  });
});

const DIGEST = '# Changes since x\n\nNews: 0.\n\nNothing new.\n';
const textFor = (count: number): string =>
  withDueNow(
    DIGEST,
    Array.from({ length: count }, (_, at) => itemOf(at + 1)),
    MONDAY
  );

describe('the digest of a new day', () => {
  it('names the items first, each with its days and on one line, and says that they are no news', () => {
    const items = [
      itemOf(1, { title: ' Send\nthe offer ', due: MONDAY, deadline: TUESDAY }),
      itemOf(2, { title: 'Call Robin', due: null, deadline: '2026-12-01' }),
      itemOf(3, { title: 'Read', due: MONDAY }),
    ];

    expect(withDueNow(DIGEST, items, MONDAY).split('\n')).toEqual([
      '# Changes since x',
      '',
      '## A new day',
      '',
      'Nothing is new, but the last plan is not of 2026-12-07. This open work is late, or due by 2026-12-08. It is not news.',
      '',
      '- #1 Send the offer (deadline 2026-12-08, due 2026-12-07)',
      '- #2 Call Robin (deadline 2026-12-01)',
      '- #3 Read (due 2026-12-07)',
      '',
      'News: 0.',
      '',
      'Nothing new.',
      '',
    ]);
  });

  it('says that the open work cannot be read', () => {
    expect(withUnreadItems(DIGEST, 'cannot read x')).toBe(
      '# Changes since x\n\n## A new day\n\nNothing is new, but the open work cannot be read: cannot read x. Tell the owner. If he has a backup, it can bring the open work back: what is newer than the backup then stands only in the archive folder. Never restore without his yes.\n\nNews: 0.\n\nNothing new.\n'
    );
  });

  it('names ten, and counts the rest', () => {
    expect(textFor(10)).toContain('- #10 ');
    expect(textFor(10)).not.toContain('more');
    expect(textFor(12)).not.toContain('- #11 ');
    expect(textFor(12)).toContain('\n- and 2 more\n');
  });
});
