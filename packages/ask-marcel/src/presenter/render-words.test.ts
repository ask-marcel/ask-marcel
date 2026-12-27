import { describe, expect, it } from 'bun:test';
import { renderWords, renderWordsInput } from './render-words.ts';

describe('printing the words', () => {
  it('prints one JSON document with the counts and the found words', () => {
    const found = [{ word: 'TFR', notes: 3, note: 'Mailbox/a.md', meaning: null }];
    const view = { file: '/work/.marcel/memory/glossary.md', words: 12, left: 1, notes: 40, mayAsk: true, found };

    expect(JSON.parse(renderWords(view))).toEqual(view);
  });

  it('prints what `words --input` did', () => {
    const view = { file: '/work/.marcel/memory/glossary.md', words: 12, done: 1, refused: [{ at: 2, why: 'the copy has no such note' }] };

    expect(JSON.parse(renderWordsInput(view))).toEqual(view);
  });
});
