import { describe, expect, it } from 'bun:test';
import { createWordsWorld, notes, rowsIn } from '../test-helpers/words-world.ts';

// A meaning needs a sign that somebody explains the word, and not only words with the right first letters beside it.
const EARLIER = '2026-12-10T08:00:00Z';
const LATER = '2026-12-19T08:00:00Z';
const meaningIn = async (text: string, word: string): Promise<string | null | undefined> => {
  const { found } = await createWordsWorld({ ...notes(3, `the ${word} is late`), 'Chats/a.md': { text, at: EARLIER } }).refreshed();
  return found.find((one) => one.word === word)?.meaning;
};

describe('words that only have the right first letters', () => {
  it.each([
    ['AI - against the invoice'],
    ['AI: against the invoice'],
    ['we book the AI – against the invoice of May'],
    ['please pay the AI (against the invoice)'],
    ['please pay the AI (against invoices of May)'],
    ['we pay against the invoice (AI)'],
    ['we pay against the invoice - AI'],
    ['pay against the invoice, or AI'],
    ['ask Adam Ivers - AI'],
    ['AI: Against the Invoice'],
    ['AI - Against the Invoice'],
    ['AI - against invoices'],
    ['| AI | against the invoice |'],
    ['| AI | Against the Invoice |'],
    ['the AI is Adam Ivers'],
    ['the AI - Adam Ivers'],
    ['AI - Adam Ivers of sales'],
    ['please tick all items "AI"'],
  ])('are no meaning of a short form with two letters: %s', async (text) => {
    expect(await meaningIn(text, 'AI')).toBeNull();
  });

  it.each([
    ['we sent the TFR - they found rules in it'],
    ['the TFR: they found rules'],
    ['now they found rules - TFR'],
    ['they found rules, or TFR'],
    ['TFR - they found rules in it'],
    ['please send the Technical File Review today, the TFR is late'],
    ['Tom Fisher Robin asks for the TFR'],
    ['we did a technical file review (TFR is late'],
    ['we did a technical file review (TFR is late)'],
    ['they found rules "TFR"'],
    ['we say they found rules: TFR'],
    ['they found rules - TFR is late'],
    ['the TFR is the final report'],
    ['the TFR is too far right'],
    ['| the TFR is late | they found rules in it |'],
    ['| TFR | they found | rules |'],
    ['TFR, they found rules (new)'],
    ['they found rules (2 TFR)'],
    ['they found rules (TFR x)'],
    ['they found re-runs, or TFR'],
    ['they found rules (TFR is no good)'],
    ['see (new) they found rules, TFR, QA'],
    ['x=3, they found rules, TFR'],
    ['TFR, they found rules = 3'],
    ['TFR, They Found Rules - all'],
    ['now - They Found Rules, TFR'],
    ['the TFR - tidyUp fileSync runAll'],
  ])('are no meaning of a longer one: %s', async (text) => {
    expect(await meaningIn(text, 'TFR')).toBeNull();
  });
});

describe('a real sign', () => {
  it.each([
    ['AI', 'the Artificial Intelligence (AI) team', 'Artificial Intelligence'],
    ['AI', 'the artificial intelligence (AI) team', 'artificial intelligence'],
    ['AI', 'the AI (artificial intelligence) team', 'artificial intelligence'],
    ['AI', 'AI = artificial intelligence', 'artificial intelligence'],
    ['AI', 'AI means artificial intelligence for us', 'artificial intelligence'],
    ['TP', 'the Terms of Payment (TP)', 'Terms of Payment'],
    ['TP', 'TP = terms of payment', 'terms of payment'],
    ['TP', 'terms of payment = TP', 'terms of payment'],
    ['TP', 'the TP (Terms of Payment of May)', 'Terms of Payment'],
    ['TFR', 'the technical file review (TFR, version 2)', 'technical file review'],
    ['TFR', 'the TFR (technical file review of May)', 'technical file review'],
    ['TFR', 'technical file review = TFR', 'technical file review'],
    ['QA', 'QA: Quality Assurance', 'Quality Assurance'],
    ['QA', '- QA - Quality Assurance', 'Quality Assurance'],
    ['QA', '2. **QA** – Quality Assurance.', 'Quality Assurance'],
    ['TFR', '- TFR: technical file review', 'technical file review'],
    ['TFR', '* TFR - technical file review', 'technical file review'],
    ['TFR', '1. TFR – technical file review', 'technical file review'],
    ['TFR', '12) TFR – technical file review', 'technical file review'],
    ['TFR', 'the TFR - Technical File Review of May', 'Technical File Review'],
    ['TFR', '| TFR | Technical File Review |', 'Technical File Review'],
    ['TFR', '| 3 | Technical File Review | TFR | open |', 'Technical File Review'],
    ['QA', '|QA|Quality Assurance|', 'Quality Assurance'],
    ['TFR', '| TFR = Technical File Review |', 'Technical File Review'],
    ['TFR', '| the technical file review (TFR) is late |', 'technical file review'],
    ['TFR', 'TFR = Technical File Review |', 'Technical File Review'],
    ['TFR', 'all Technical File Reviews (TFRs) are late', 'Technical File Reviews'],
    ['TFR', 'TFRs = Technical File Reviews', 'Technical File Reviews'],
    ['TFR', '"TFR" means Technical File Review', 'Technical File Review'],
    ['TFR', '„TFR“ steht für Technical File Review', 'Technical File Review'],
    ['TFR', '_TFR_ = technical file review', 'technical file review'],
    ['TFR', '*TFR* refers to technical file review', 'technical file review'],
    ['R&D', 'our R&D (research and development) team', 'research and development'],
    ['R&D', 'our research and development (R&D) team', 'research and development'],
    ['R&D', 'R&D: research and development', 'research and development'],
    ['AI', 'AI: Artificial Intelligence', 'Artificial Intelligence'],
    ['AI', 'Artificial Intelligence - AI', 'Artificial Intelligence'],
    ['TFR', 'the TFR (= technical file review)', 'technical file review'],
    ['TFR', 'the technical file review (= TFR)', 'technical file review'],
    ['TFR', 'the technical file review (short: TFR)', 'technical file review'],
    ['TFR', 'the technical file review (the "TFR")', 'technical file review'],
    ['TFR', 'the technical file review [TFR] is late', 'technical file review'],
    ['TFR', 'the technical file review (TFR/QA)', 'technical file review'],
    ['PO', 'the purchase order (PO number 12)', 'purchase order'],
    ['PO', 'the purchase order (PO no. 12)', 'purchase order'],
    ['TFR', 'TFR / Technical File Review', 'Technical File Review'],
    ['TFR', 'TFR → technical file review', 'technical file review'],
    ['TFR', 'TFR -> technical file review', 'technical file review'],
    ['TFR', 'the TFR is Technical File Review', 'Technical File Review'],
    ['TFR', 'technical file review: TFR', 'technical file review'],
    ['TFR', 'technical file review - TFR.', 'technical file review'],
    ['TFR', '- [ ] TFR: technical file review', 'technical file review'],
    ['TFR', 'a) TFR: technical file review (new)', 'technical file review'],
    ['TFR', 'see Technical File Review "TFR"', 'Technical File Review'],
    ['TFR', 'see technical file review (“TFR”)', 'technical file review'],
    ['TFR', 'the TFR ( = technical file review)', 'technical file review'],
    ['TFR', 'the technical file review ( short: TFR)', 'technical file review'],
    ['TFR', 'the technical file review ( = TFR)', 'technical file review'],
    ['TFR', '| TFR | | Technical File Review |', 'Technical File Review'],
    ['TFR', '请看technical file review（TFR）', 'technical file review'],
  ])('gives the meaning of %s: %s', async (word, text, meaning) => {
    expect(await meaningIn(text, word)).toBe(meaning);
  });
});

describe('the plural of a word', () => {
  it('is enough for the program to take the meaning', async () => {
    const world = createWordsWorld({ 'Chats/a.md': { text: 'Technical File Reviews (TFRs)', at: EARLIER } });
    await world.input({ op: 'meaning', word: 'TFR', meaning: 'Technical File Reviews', note: 'Chats/a.md' });

    expect(rowsIn(world.files)).toHaveLength(1);
  });

  it('is enough with two letters too', async () => {
    const world = createWordsWorld({ 'Chats/a.md': { text: 'Purchase Orders (POs)', at: EARLIER } });

    expect(await world.input({ op: 'meaning', word: 'PO', meaning: 'Purchase Orders', note: 'Chats/a.md' })).toMatchObject({ value: { done: 1, refused: [] } });
  });

  it('can be in the meaning too', async () => {
    const world = createWordsWorld({ 'Chats/a.md': { text: 'GPO = Group of POs', at: EARLIER } });

    expect(await world.input({ op: 'meaning', word: 'GPO', meaning: 'Group of POs', note: 'Chats/a.md' })).toMatchObject({ value: { done: 1, refused: [] } });
  });

  it.each([
    ['HA', 'the shop has high availability', 'high availability'],
    ['PLU', 'a price list unit plus tax', 'price list unit'],
  ])('is not a normal word in small letters: %s', async (word, text, meaning) => {
    const world = createWordsWorld({ 'Chats/a.md': { text, at: EARLIER } });

    expect(await world.input({ op: 'meaning', word, meaning, note: 'Chats/a.md' })).toMatchObject({
      value: { done: 0, refused: [{ why: 'the note does not have this word' }] },
    });
  });
});

describe('a file that the sync tool writes for itself', () => {
  const TECHNICAL = ['Mailbox/_index.md', 'Chats/_index.md', 'Chats/team/_index.md', 'Mailbox/_sync-report.md', 'Calendar/_archive/2026-12-08/a.md'];

  it('is never the note of a word', async () => {
    const technical = Object.fromEntries(TECHNICAL.map((path) => [path, { text: 'TFR = Technical File Review', at: LATER }]));
    const { found, notes: count } = await createWordsWorld({ ...technical, ...notes(3, 'the TFR is late') }).refreshed();

    expect(found).toEqual([{ word: 'TFR', notes: 3, note: 'Mailbox/0.md', meaning: null }]);
    expect(count).toBe(3);
  });

  it('does not count as a note with the word', async () => {
    const seeded = { ...notes(2, 'the TFR is late'), 'Mailbox/_index.md': { text: 'the TFR is late', at: LATER } };

    expect(await createWordsWorld(seeded).refreshed()).toMatchObject({ found: [] });
  });

  it('or that is no note is not read, and a note of the first day is', async () => {
    const day = { text: 'the TFR is late', at: '2026-12-06' };
    const seeded = { ...notes(2, 'the TFR is late'), 'Mailbox/files/list.csv': { text: 'the TFR is late', at: LATER } };

    expect(await createWordsWorld(seeded).refreshed()).toMatchObject({ notes: 2, found: [] });
    expect(await createWordsWorld({ ...seeded, 'Chats/first.md': day }).refreshed()).toMatchObject({ notes: 3, found: [{ word: 'TFR', notes: 3 }] });
  });

  it.each(['Mailbox/x/_attachments/.NET guide.docx.md', 'Chats/.NET group/2026-12.md', 'Chats/_index of words.md'])(
    'is not a note with a name of another kind: %s',
    async (note) => {
      const world = createWordsWorld({ ...notes(3, 'the TFR is late'), [note]: { text: 'TFR = Technical File Review', at: EARLIER } });
      const { found } = await world.refreshed();
      expect(found).toMatchObject([{ note, meaning: 'Technical File Review' }]);

      expect(await world.input({ op: 'meaning', word: 'TFR', meaning: 'Technical File Review', note })).toMatchObject({ value: { done: 1 } });
    }
  );

  it.each(TECHNICAL)('cannot explain a word to the program: %s', async (note) => {
    const world = createWordsWorld({ [note]: { text: 'TFR = Technical File Review', at: LATER } });
    const result = await world.input({ op: 'meaning', word: 'TFR', meaning: 'Technical File Review', note });

    expect(result).toMatchObject({ value: { done: 0, refused: [{ at: 1, why: 'the sync tool writes this file for itself: name the note that explains the word' }] } });
    expect(rowsIn(world.files)).toEqual([]);
  });
});
