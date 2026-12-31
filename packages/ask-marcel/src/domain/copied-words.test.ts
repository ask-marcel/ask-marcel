import { describe, expect, it } from 'bun:test';
import { NO_TEXT } from '../test-helpers/page-world.ts';
import { copiedWords } from './copied-words.ts';
import type { PlanText } from './plan-text.ts';

const textOf = (fields: Partial<PlanText>): PlanText => ({ ...NO_TEXT, ...fields });
const copiedIn = (fields: Partial<PlanText>): ReadonlyArray<string> => copiedWords(textOf(fields), textOf(fields)).map((one) => one.split(':', 1)[0] ?? '');
const facts = (...needToKnow: ReadonlyArray<string>): PlanText => textOf({ needToKnow });

describe('the words of an earlier plan', () => {
  it('may not name a day, also inside a longer text, and are fine when they are written new', () => {
    const before = facts('**Offer.** The offer is due today. The supplier is late.');

    const found = ['needToKnow: "The offer is due today"'];

    for (const text of ['The supplier is late. The  offer is due today.', '- **Now:** read it!\nThe offer is due today', '"Late." The offer is due today! More.']) {
      expect(copiedWords(facts(text), before)).toEqual(found);
    }
    expect(copiedWords(facts('The supplier is late.', 'The offer was due on 2026-12-04.', 'The report is due today.'), before)).toEqual([]);
  });

  it.each([
    'The call is TOMORROW',
    'Sam answered yesterday',
    'Due on Friday, at noon',
    "La réponse part aujourd'hui",
    'La réponse part aujourd’hui',
    'Réunion mardi',
    'Das Angebot muss heute raus',
    'Am Donnerstag kommt der Plan',
    'La oferta vence hoy',
    '报价今天到期',
    '星期五开会',
    '見積もりは明日です',
    '견적은 오늘까지입니다',
  ])('are found in the language of the owner: %p', (sentence) => {
    expect(copiedIn({ needToKnow: [sentence] })).toEqual(['needToKnow']);
  });

  it('are the same words with other signs around them', () => {
    expect(copiedWords(facts('- **The offer** is  due: Today'), facts('The offer is due today.'))).toHaveLength(1);
    expect(copiedWords(facts('**!** ...'), facts('**!** ...'))).toEqual([]);
  });

  it('with a word that only holds the name of a day, or with a short form, are fine', () => {
    for (const word of ['Sam sat in the sun', 'The mon, tue and wed columns', 'Le mar et la mer', 'Er mag das so', 'The Mondayish plan', 'Todays', 'Ann Sundayson', 'Heutige Lage'])
      expect(copiedIn({ needToKnow: [word] })).toEqual([]);
  });

  it('may not be the same summary, or be done again, in any words', () => {
    expect(copiedIn({ summary: 'The offer counts most. Then the plan.' })).toEqual(['summary', 'summary']);
    expect(copiedIn({ doneSinceLastPlan: ['The offer went out'] })).toEqual(['doneSinceLastPlan']);
    expect(copiedIn({ summary: '', learned: ['Sam wants short mails'], fyi: ['Budget — Ann'] })).toEqual([]);
    expect(copiedWords(textOf({ summary: 'The offer counts most. Two more are due.' }), textOf({ summary: 'The offer counts most.' }))).toEqual([]);
  });

  it('are looked for in each free text, and not in names or in the section of a plugin', () => {
    const [day, start] = ['Do it today', '2026-12-08T07:30:00Z'];
    const row = { thread: 'a.md', folder: 'Friday', rule: null, summary: day };
    const texts: Partial<PlanText> = {
      learned: [day],
      fyi: [day],
      rows: [{ start, end: null, type: 'Friday round', text: day }],
      meetingNotes: { e1: day },
      sections: [
        { title: 'Friday', body: `| A |\n${day}` },
        { title: 'Week', body: day, plugin: 'week-ahead' },
      ],
      cleanUp: { moves: [row], stay: [], otherMoves: [{ ...row, from: 'Today' }] },
      firstPage: {
        now: [{ id: 1, text: day }],
        decide: [{ id: 2, text: 'Now?', advice: day }, { id: 3 }],
        notes: [{ id: 4, text: 'Call on Monday' }],
        team: [{ who: 'Today', ids: [5], text: 'Ask on Tuesday' }],
      },
    };

    const table = '| Work | Day |\n|:---|:---|\n| The offer | due today |\n| The budget | 2026-12-09 |';
    expect(copiedWords(textOf({ sections: [{ title: 'Offers', body: table }] }), textOf({ sections: [{ title: 'Old', body: table }] }))).toHaveLength(1);
    expect(copiedIn(texts)).toEqual(['learned', 'fyi', 'rows', 'meetingNotes', 'sections', 'cleanUp', 'firstPage', 'firstPage', 'firstPage']);
  });
});
