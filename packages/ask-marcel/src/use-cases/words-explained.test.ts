import { describe, expect, it } from 'bun:test';
import { createWordsWorld, notes, rowsIn } from '../test-helpers/words-world.ts';

const EARLIER = '2026-12-10T08:00:00Z';
const LATE = notes(3, 'the TFR is late');

describe('the note that explains a word', () => {
  it.each([
    ['the Technical File Review (TFR) is late', 'Technical File Review'],
    ['TFR = Technical File Review', 'Technical File Review'],
    ['TFR: technical file review, on paper', 'technical file review'],
    ['TFR - Technical File Review', 'Technical File Review'],
    ['**TFR** – Technical File Review', 'Technical File Review'],
    ['TFR means technical file review.', 'technical file review'],
    ['The TFR stands for Technical File Review', 'Technical File Review'],
    ['Technical File Review - TFR', 'Technical File Review'],
    ['the Technical File Review, or TFR', 'Technical File Review'],
    ['please send the Technical File Review today, the TFR is late', 'Technical File Review'],
    ['THE TFR (TECHNICAL FILE REVIEW) IS LATE', 'TECHNICAL FILE REVIEW'],
  ])('is the one that the command names, and the program takes it: %s', async (text, meaning) => {
    const world = createWordsWorld({ ...LATE, 'Chats/a.md': { text, at: EARLIER } });
    const { found } = await world.refreshed();
    expect(found).toMatchObject([{ word: 'TFR', note: 'Chats/a.md', meaning }]);
    const [first] = found;

    expect(await world.input({ op: 'meaning', word: 'TFR', meaning: first?.meaning, note: first?.note })).toMatchObject({ value: { done: 1, refused: [] } });
    expect(rowsIn(world.files)).toHaveLength(1);
  });

  it.each([
    'the TFR is late: they find rules',
    'TFR - see the file',
    'they found reports of the TFR',
    'TFR: the full report',
    'Technical File - Review TFR',
    'TFRX = Technical File Review',
  ])('is not one with other words: %s', async (text) => {
    const { found } = await createWordsWorld({ ...LATE, 'Chats/a.md': { text, at: EARLIER } }).refreshed();

    expect(found).toMatchObject([{ word: 'TFR', note: 'Mailbox/0.md', meaning: null }]);
  });

  it('is the newest one of those that explain it', async () => {
    const seeded = {
      ...LATE,
      'Chats/old.md': { text: 'Team Fire Rules (TFR)', at: '2026-12-09T08:00:00Z' },
      'Chats/new.md': { text: 'Technical File Review (TFR)', at: EARLIER },
    };

    expect(await createWordsWorld(seeded).refreshed()).toMatchObject({ found: [{ note: 'Chats/new.md', meaning: 'Technical File Review' }] });
  });

  it.each([
    ['the Plan Xenia and the PX', 'Mailbox/0.md', null],
    ['PX = Plan Xenia', 'Chats/a.md', 'Plan Xenia'],
  ])('two letters need a sign between the word and the meaning: %s', async (text, note, meaning) => {
    const world = createWordsWorld({ ...notes(3, 'the PX is late'), 'Chats/a.md': { text, at: EARLIER } });

    expect(await world.refreshed()).toMatchObject({ found: [{ word: 'PX', note, meaning }] });
  });

  it.each([
    [113, 'Chats/a.md'],
    [114, 'Mailbox/0.md'],
  ])('has a meaning that the program takes: at most 120 letters (%i in the first word)', async (count, note) => {
    const text = `TFR = ${'T'.padEnd(count - 5, 'o')} File Review`;
    const { found } = await createWordsWorld({ ...LATE, 'Chats/a.md': { text, at: EARLIER } }).refreshed();

    expect(found).toMatchObject([{ word: 'TFR', note }]);
  });
});
