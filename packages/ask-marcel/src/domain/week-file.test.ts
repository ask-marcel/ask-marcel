import { describe, expect, it } from 'bun:test';
import { itemOf, manyItems, meetingOf, NO_TEXT, TODAY, viewOf } from '../test-helpers/page-world.ts';
import { countsIn, LATER, pageOf, rowIds, sectionIn, SHORT, textWith, weekOf } from '../test-helpers/week-world.ts';
import { renderPlan } from './plan-view.ts';
import { readerWords } from './reader-words.ts';

const formAt = (count: number, old: string): boolean => weekOf({ items: manyItems(count) }, old).plan.includes('\n# Annex\n');
const wordsAt = (count: number): number => {
  const view = viewOf({ items: manyItems(count), notes: '' });
  return readerWords(renderPlan(view));
};
const largest = (limit: number): number => Array.from({ length: 80 }, (_, count) => count).findLast((count) => wordsAt(count) <= limit) ?? 0;

const subject = (words: number): string => Array.from({ length: words }, (_, at) => `m${at}`).join(' ');
// A day with one meeting, whose subject has so many words.
const dayWith = (words: number): string => pageOf({ items: manyItems(240), meetings: [meetingOf('E1', '2026-12-08T08:00:00Z', '2026-12-08T08:30:00Z', subject(words))] });

describe('the form of the week file', () => {
  it('a plan with few items stays the file that it was, with no first page', () => {
    const fields = { items: manyItems(20), meetings: [meetingOf('E1', '2026-12-08T08:00:00Z', '2026-12-08T08:30:00Z', 'Weekly review')] };

    expect(weekOf(fields)).toEqual({ plan: renderPlan(viewOf(fields)) });
    expect(weekOf({ ...fields, text: textWith({ now: [{ id: 9999 }] }) }).plan).not.toContain('# Annex');
  });

  it('with 240 items, one page of 700 words at most stands before the full plan, which loses nothing', () => {
    const fields = { items: [...manyItems(240), itemOf(900, { state: 'done' })], pastDays: ['## Monday 2026-12-07 (plan made 09:00)\n\nA quiet day.'], notes: 'Call the bank.' };
    const { plan, firstPage } = weekOf(fields);
    const [page = '', annex = ''] = plan.split('\n# Annex\n', 2);

    expect(firstPage).toBe('by date');
    expect(readerWords(page)).toBeLessThanOrEqual(700);
    expect(annex).toStartWith('\nThe full plan, week of 2026-12-07: all 240 open items, those of the page above too.\n\n- Made: ');
    expect(annex).toEndWith(renderPlan(viewOf(fields)).split('\n').slice(2).join('\n'));
    expect(plan).toEndWith('## Your notes\n\nCall the bank.\n');
  });

  it('no open item is missing: the rows and the counts of the page give all of them, and no item has two rows', () => {
    for (const count of [60, 100, 240, 400]) {
      const page = weekOf({ items: manyItems(count) }).plan.split('\n# Annex\n', 1)[0] ?? '';
      const ids = rowIds(page);

      expect([count, new Set(ids).size, ids.length + countsIn(page)]).toEqual([count, ids.length, count]);
      expect(ids.length).toBeGreaterThan(12);
    }
  });

  it('the short form comes over 700 words, and goes only under 500, so that the form does not change each day', () => {
    const [low, high] = [largest(500), largest(700)];

    expect([formAt(high, ''), formAt(high + 1, '')]).toEqual([false, true]);
    expect([formAt(low, SHORT), formAt(low + 1, SHORT)]).toEqual([false, true]);
    const full = renderPlan(viewOf());
    expect(formAt(high, full)).toBe(false);
    expect(formAt(high, `${full}\n${SHORT}`)).toBe(false);
    expect(formAt(high, `My ${SHORT}`)).toBe(false);
    expect(formAt(high, SHORT.replace('12-07', '12-07 (my copy)'))).toBe(false);
    expect(formAt(high, SHORT.replaceAll('\n', '\r\n'))).toBe(true);
  });

  it('the days before today and the notes of the owner do not count: they are no items', () => {
    const long = 'word '.repeat(900);

    expect(weekOf({ pastDays: [`## Monday 2026-12-07 (plan made 09:00)\n\n${long}`], notes: long })).not.toHaveProperty('firstPage');
    expect(weekOf({ text: { ...NO_TEXT, sections: [{ title: 'Clean-up', body: long }] } })).toHaveProperty('firstPage', 'by date');
  });
});

describe('the first page that the program makes by date', () => {
  it('takes what is due today, then what is late, the newest first, and names in Team each chat one time', () => {
    const items = [
      itemOf(1, { due: '2026-12-01' }),
      itemOf(2, { due: '2026-12-07' }),
      itemOf(3, { due: TODAY }),
      itemOf(4, { kind: 'task', due: TODAY }),
      itemOf(5, { kind: 'decision', title: 'Later?', due: '2026-12-30' }),
      itemOf(6, { kind: 'decision', title: 'Now?', due: TODAY, why: 'the price changed' }),
      itemOf(7, { kind: 'waiting', who: 'Nina', due: TODAY, keys: { chat: 'c1' } }),
      itemOf(8, { kind: 'waiting', who: 'Nina', due: '2026-12-03', keys: { chat: 'c2' } }),
      itemOf(9, { kind: 'waiting', who: 'Nina B.', due: TODAY, keys: { chat: 'c1' } }),
      itemOf(10, { kind: 'waiting', due: TODAY }),
      itemOf(11, { kind: 'waiting', who: 'Omar', due: '2026-12-09' }),
      itemOf(12, { due: TODAY, state: 'done' }),
      ...LATER,
    ];
    const page = pageOf({ items });

    expect(rowIds(sectionIn(page, 'Now'))).toEqual(['#3', '#4', '#2', '#1']);
    expect(rowIds(sectionIn(page, 'Decide'))).toEqual(['#6', '#5']);
    expect(sectionIn(page, 'Decide')).toContain('| #6 | Now? |  | 2026-12-08 |');
    expect(sectionIn(page, 'Team').split('\n').slice(2)).toEqual([
      '| Nina | Item 7; Item 9 | #7 #9 |',
      '| Not known | Item 10 | #10 |',
      '| Nina | Item 8 | #8 (due 2026-12-03, late) |',
    ]);
    expect(page).not.toContain('## Notes to self');
  });

  it('shows the subject of a meeting with no space around it', () => {
    const page = pageOf({ items: LATER, meetings: [meetingOf('E1', '2026-12-08T08:00:00Z', '2026-12-08T08:30:00Z', ' Review of the offer  ')] });

    expect(sectionIn(page, 'Meetings')).toContain('| Review of the offer |');
  });

  it('cuts a long title, and says so', () => {
    const long = Array.from({ length: 30 }, (_, at) => `word${at}`).join(' ');
    const page = pageOf({
      items: [itemOf(1, { due: TODAY, title: long }), itemOf(2, { kind: 'decision', title: `${long} ${long}` }), itemOf(3, { kind: 'waiting', due: TODAY, title: long }), ...LATER],
    });

    expect(sectionIn(page, 'Now')).toContain('word23 word24… |');
    expect(sectionIn(page, 'Decide')).toContain('word3 word4… |');
    expect(sectionIn(page, 'Team')).toContain('word23 word24… |');
  });

  it('takes rows out until the page has 700 words, also with a day full of meetings', () => {
    const meetings = Array.from({ length: 30 }, (_, at) =>
      meetingOf(`E${at}`, `2026-12-08T0${at % 10}:00:00Z`, `2026-12-08T0${at % 10}:30:00Z`, `Meeting ${at} on the plan of the next year`)
    );
    const page = pageOf({ items: manyItems(240), meetings });

    expect(readerWords(page)).toBeLessThanOrEqual(700);
    expect(readerWords(page)).toBeGreaterThan(660);
    expect(page.match(/Meeting \d+ on/g)).toHaveLength(30);
    expect(rowIds(page).length + countsIn(page)).toBe(240);
  });

  it('leaves a page of exactly 700 words as it is, and takes a row out of one with a word more', () => {
    const room = 700 - readerWords(dayWith(1));
    const [last, next] = [dayWith(room + 1), dayWith(room + 2)];

    expect(readerWords(last)).toBe(700);
    expect(rowIds(next)).toHaveLength(rowIds(last).length - 1);
  });

  it('cuts a long summary, a long fact and a long meeting note: their full text is in the annex', () => {
    const long = Array.from({ length: 400 }, (_, at) => `w${at}`).join(' ');
    const text = { ...NO_TEXT, summary: long, needToKnow: [long, 'Short'], meetingNotes: { E1: long } };
    const { plan } = weekOf({ items: manyItems(240), text, meetings: [meetingOf('E1', '2026-12-08T08:00:00Z', '2026-12-08T08:30:00Z', 'Review')] });
    const [page = '', annex = ''] = plan.split('\n# Annex\n', 2);

    expect(page).toContain('\nw0 w1 ');
    expect(page).toContain(' w59…\n\n- w0 ');
    expect(page).toContain(' w39…\n- Short\n');
    expect(page).toContain(' w24… |\n');
    expect(rowIds(page).length).toBeGreaterThan(20);
    expect(annex.split(long)).toHaveLength(4);
  });

  it('keeps each meeting of a day that has too many for the page, and no row of an item', () => {
    const meetings = Array.from({ length: 90 }, (_, at) => meetingOf(`E${at}`, '2026-12-08T08:00:00Z', '2026-12-08T08:30:00Z', `Meeting ${at} on the plan of the next year`));
    const page = pageOf({ items: manyItems(240), meetings });

    expect(page.match(/Meeting \d+ on/g)).toHaveLength(90);
    expect(countsIn(page)).toBe(240);
  });
});
