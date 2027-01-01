import { describe, expect, it } from 'bun:test';
import type { Item } from './items.ts';
import { renderItemBook } from './items.ts';
import { rescueItems } from './rescued-items.ts';

const DAY = '2026-12-07T09:00:00.000Z';
const LATER = '2026-12-08T09:00:00.000Z';
const itemOf = (id: number, change: Partial<Item> = {}): Item => ({
  id,
  kind: 'action',
  state: 'open',
  title: `Work ${id}`,
  due: null,
  who: null,
  keys: { thread: `t${id}` },
  links: {},
  since: DAY,
  updated: DAY,
  closed: null,
  why: null,
  ...change,
});
const ITEMS = [itemOf(1), itemOf(2, { state: 'done', closed: DAY }), itemOf(3, { deadline: '2026-12-09', who: 'Kim' })];
const WHOLE = renderItemBook({ nextId: 4, items: ITEMS });
const idsOf = (text: string): ReadonlyArray<number> => rescueItems(text).items.map(({ id }) => id);

const bookOf = (...items: ReadonlyArray<Item>): string => JSON.stringify({ nextId: 'x', items });

describe('what can still be read of a damaged item file', () => {
  it('a file that is cut at any byte gives each whole item before the cut, and never a part of one', () => {
    const ends = ITEMS.map(({ id }) => WHOLE.indexOf('\n    }', WHOLE.indexOf(`"id": ${id},`)) + '\n    }'.length);
    const start = WHOLE.indexOf('4,') + '4,'.length;
    for (let cut = 0; cut < WHOLE.length - 1; cut += 1) {
      const { items, nextId, lost, isAtLeast } = rescueItems(WHOLE.slice(0, cut));
      const whole = ITEMS.slice(0, ends.filter((end) => end <= cut).length);

      expect([cut, items]).toEqual([cut, whole]);
      expect([cut, nextId, lost, isAtLeast]).toEqual(cut < start ? [cut, 1, 0, true] : [cut, 4, 3 - whole.length, false]);
    }
  });

  it('a file with one bad item in the middle gives the others, also with the line ends of Windows', () => {
    const hole = WHOLE.replace('"title": "Work 2"', '"title": "Wo\0\0');

    expect(rescueItems(hole)).toEqual({ items: [itemOf(1), ITEMS[2] ?? itemOf(3)], nextId: 4, lost: 1, isAtLeast: false, renumbered: [] });
    expect(idsOf(hole.replaceAll('\n', '\r\n'))).toEqual([1, 3]);
  });

  it('a cut in the first two lines never gives a number that is not whole, and says that more can be lost', () => {
    const long = renderItemBook({ nextId: 1234, items: ITEMS });
    const end = long.indexOf('1234,') + '1234,'.length;
    for (let cut = 0; cut <= end; cut += 1) {
      const { nextId, isAtLeast, items } = rescueItems(long.slice(0, cut));
      expect([cut, nextId, isAtLeast, items]).toEqual(cut < end ? [cut, 1, true, []] : [cut, 1234, false, []]);
    }
  });

  it('the next number is over each number that is seen, also over the one at the start of the file', () => {
    const low = WHOLE.replace('"nextId": 4', '"nextId": 2').slice(0, -12);

    expect(rescueItems(low)).toMatchObject({ items: ITEMS.slice(0, 2), nextId: 4, lost: 1 });
    expect(rescueItems(WHOLE.replace('"nextId": 4', '"nextId": 9').slice(0, -3)).nextId).toBe(9);
    expect(rescueItems('"id": 7,\n"id": 5,').nextId).toBe(8);
  });

  it('two items whose border is gone do not become one', () => {
    const joined = WHOLE.replace('\n    },\n    {\n      "id": 2', ',\n      "id": 2').slice(0, -3);

    expect(rescueItems(joined)).toMatchObject({ items: ITEMS.slice(2), lost: 2 });

    const twice = WHOLE.replace('        "thread": "t1"', '        "thread": "t1",\n        "thread": "t2"').slice(0, -3);
    expect(idsOf(twice)).toEqual([2, 3]);
  });

  it('a file with no start counts from the highest number that is seen, and can have lost more', () => {
    const noStart = WHOLE.slice(WHOLE.indexOf('"kind"'));

    expect(rescueItems(noStart)).toEqual({ items: ITEMS.slice(1), nextId: 4, lost: 1, isAtLeast: true, renumbered: [] });
  });

  it('a whole list with a wrong number at its start lost nothing, also with a number that was free before', () => {
    const wrong = JSON.stringify({ nextId: '9', items: [itemOf(1), itemOf(7)] });

    expect(rescueItems(wrong)).toEqual({ items: [itemOf(1), itemOf(7)], nextId: 8, lost: 0, isAtLeast: false, renumbered: [] });
    expect(rescueItems(wrong.replace('"9"', '9')).nextId).toBe(9);
  });

  it('a whole list with wrong items gives the other ones, and the count of the wrong ones', () => {
    const wrong = JSON.stringify({ nextId: 10, items: [itemOf(1), { ...itemOf(2), kind: 'other' }, null, itemOf(1_000_000_000), itemOf(3)] });

    expect(rescueItems(wrong)).toEqual({ items: [itemOf(1), itemOf(3)], nextId: 10, lost: 3, isAtLeast: false, renumbered: [] });
  });

  it('a text with no item gives an empty list, and a number that the damage made long does not count', () => {
    const empty = { items: [], nextId: 1, lost: 0, isAtLeast: true, renumbered: [] };

    for (const text of ['', '\0\0\0', '{}', '[]', 'null']) expect([text, rescueItems(text)]).toEqual([text, empty]);
    expect(rescueItems('{\n  "nextId": 1234567890,')).toEqual(empty);
    expect(rescueItems('{\n  "nextId": 123456789,')).toMatchObject({ nextId: 123_456_789, lost: 123_456_788, isAtLeast: false });
  });
});

describe('two items with one number', () => {
  it('stay as one when they are the same in each field', () => {
    const twice = bookOf(itemOf(1), itemOf(2), itemOf(1));

    expect(rescueItems(twice)).toMatchObject({ items: [itemOf(1), itemOf(2)], lost: 0, renumbered: [] });
  });

  it('both stay when they differ: the later one keeps the number, and the other one gets the next new one', () => {
    const [old, late] = [itemOf(1, { title: 'Old' }), itemOf(1, { title: 'Late', updated: LATER })];

    for (const book of [bookOf(old, late, itemOf(2)), bookOf(late, old, itemOf(2))])
      expect(rescueItems(book)).toEqual({
        items: [late, itemOf(2), { ...old, id: 3 }],
        nextId: 4,
        lost: 0,
        isAtLeast: false,
        renumbered: [{ was: 1, now: 3 }],
      });
  });

  it('get a number each when there are three, and two pairs never get the same', () => {
    const books = bookOf(itemOf(1, { title: 'a' }), itemOf(1, { title: 'b' }), itemOf(1, { title: 'c' }), itemOf(2, { title: 'd' }), itemOf(2, { title: 'e' }));

    expect(rescueItems(books)).toMatchObject({
      nextId: 6,
      renumbered: [
        { was: 1, now: 3 },
        { was: 1, now: 4 },
        { was: 2, now: 5 },
      ],
    });
    expect(idsOf(books)).toEqual([1, 2, 3, 4, 5]);
  });
});
