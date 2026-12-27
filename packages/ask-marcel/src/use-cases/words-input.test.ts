import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { textIn } from '../test-helpers/table-world.ts';
import { ASKED, createWordsWorld, GLOSSARY, notes, OPS, rowsIn } from '../test-helpers/words-world.ts';
import { applyWordsInput } from './words-input.ts';

const REVIEW = 'Hello, the technical  file\nreview is late. We call it TFR. `Secret Code`';
const MEANING = { op: 'meaning', word: 'TFR', meaning: 'Technical File Review', note: 'Mailbox/0.md' };
const HEAD = '| Nr | Word | Meaning | Source | Sure | Last used |\n|---|---|---|---|---|---|';
const refusedWith = (why: string): Readonly<Record<string, unknown>> => ({ ok: true, value: { done: 0, refused: [{ at: 1, why }] } });

describe('a meaning from a note', () => {
  it('goes in when the note has the word and the meaning', async () => {
    const world = createWordsWorld(notes(1, REVIEW));

    expect(await world.input(MEANING)).toEqual({ ok: true, value: { file: GLOSSARY, words: 1, done: 1, refused: [] } });
    expect(rowsIn(world.files)).toEqual([['1', 'TFR', 'Technical File Review', 'Mailbox, seen 2026-12-20', 'text', '2026-12-20']]);
    expect(textIn(world.files, ASKED)).toBe('');
    expect(world.deps.logger.calls).toEqual([{ level: 'info', event: 'words.changed', meta: { words: 1, done: 1, refused: 0 } }]);
  });

  it.each([
    [{ word: 'OKR' }, 'the note does not have this word'],
    [{ word: 'TF' }, 'the note does not have this word'],
    [{ meaning: 'Tax Free Return' }, 'the note does not have the meaning in these words'],
    [{ meaning: 'Secret Code' }, 'the note does not have the meaning in these words'],
    [{ meaning: '...' }, 'the note does not have the meaning in these words'],
    [{ note: 'Mailbox/9.md' }, 'the copy has no such note'],
  ])('is refused when the note does not show it: %j', async (change, why) => {
    const world = createWordsWorld(notes(1, REVIEW));

    expect(await world.input({ ...MEANING, ...change })).toMatchObject(refusedWith(why));
    expect(rowsIn(world.files)).toEqual([]);
  });

  it.each([
    ['The TFR is late. We need a new car park soon.', 'a new car park', false],
    ['The TFR is late', 'TFR', false],
    ['The TFR is late and Jane and Kim need a new car park', 'a new car park', false],
    ['The TFR is the new car park', 'the new car park', true],
    ['TFR: a new\ncar park', 'a new car park', true],
    ['the new car park, or TFR', 'the new car park', true],
    ['TFR\n\na new car park', 'a new car park', false],
    ['TFR is one two three four five a new car park', 'a new car park', true],
    ['TFR is one two three four five six a new car park', 'a new car park', false],
    ['The TFR is late. It is a technical file review.', 'technical file review', true],
    ['The TFR is a technical file', 'technical paper', false],
    ['The TFR is the TFR form', 'TFR form', true],
    ['The TFR is late\n \na new car park', 'a new car park', false],
    ['the new car park and more TFR', 'the new car park', true],
  ])('must stand together with the word: %j, %s', async (text, meaning, isDone) => {
    const world = createWordsWorld(notes(1, text));
    await world.input({ ...MEANING, meaning });

    expect(rowsIn(world.files)).toHaveLength(isDone ? 1 : 0);
  });

  it.each([
    ['The TFR is late. We need a new car park soon.', 'a new car park', 'the word and the meaning do not stand together in the note: ask the owner'],
    ['The TFR is late', 'TFR', 'the meaning is the word itself'],
  ])('and says why it is refused: %s', async (text, meaning, why) => {
    expect(await createWordsWorld(notes(1, text)).input({ ...MEANING, meaning })).toMatchObject(refusedWith(why));
  });

  it('of a short form with "&" can stand far away, when its first letters fit', async () => {
    const world = createWordsWorld(notes(1, 'R&D is late.\n\nWe do research and development.'));
    await world.input({ ...MEANING, word: 'R&D', meaning: 'research and development' });

    expect(rowsIn(world.files)).toHaveLength(1);
  });

  it('is read in a short time in one very long sentence', async () => {
    const world = createWordsWorld(notes(1, `${'TFR '.repeat(20_000)}a b c d e f g ${'car park '.repeat(20_000)}`));
    const start = performance.now();
    await world.input({ ...MEANING, meaning: 'car park' });

    expect(rowsIn(world.files)).toHaveLength(0);
    expect(performance.now() - start).toBeLessThan(4000);
  });

  it('a newer note changes the meaning of an older one', async () => {
    const world = createWordsWorld({ ...notes(1, REVIEW), ...notes(1, 'TFR: tax form return', undefined, 'Chats') });
    await world.input(MEANING);
    await world.input({ ...MEANING, word: 'tfr', meaning: 'tax form return', note: 'Chats/0.md' });

    expect(rowsIn(world.files)).toEqual([['1', 'TFR', 'tax form return', 'Chats, seen 2026-12-20', 'text', '2026-12-20']]);
  });

  it('and a word that goes out leave the other lines as they are', async () => {
    const world = createWordsWorld(notes(1, `${REVIEW} OKR is our goals. PMO is the project office.`));
    const [okr, pmo] = [
      { ...MEANING, word: 'OKR', meaning: 'our goals' },
      { ...MEANING, word: 'PMO', meaning: 'the project office' },
    ];
    await world.input(MEANING, okr, pmo);
    await world.input({ ...okr, meaning: 'goals' }, { op: 'ignore', word: 'PMO' });

    expect(rowsIn(world.files).map((cells) => cells.slice(0, 3))).toEqual([
      ['1', 'TFR', 'Technical File Review'],
      ['2', 'OKR', 'goals'],
    ]);
    expect(await world.input(pmo)).toMatchObject(refusedWith('the owner does not want this word'));
  });

  it('that the owner wrote in the same words is no conflict', async () => {
    const world = createWordsWorld(notes(1, REVIEW));
    await world.files.writeText(GLOSSARY, `${HEAD}\n|  | TFR | Technical File Review |  |  |  |\n`);

    expect(await world.input(MEANING)).toMatchObject({ value: { done: 1 } });
  });

  it('never goes over the words of the owner', async () => {
    const world = createWordsWorld(notes(1, REVIEW));
    await world.files.writeText(GLOSSARY, `${HEAD}\n|  | TFR | my words |  |  |  |\n`);

    expect(await world.input(MEANING)).toMatchObject(refusedWith('the owner wrote the meaning: only the owner changes it, in the file'));
    expect(await world.input({ op: 'ignore', word: 'TFR' })).toMatchObject(refusedWith('the owner wrote in this line: only the owner takes it out'));
    expect(rowsIn(world.files)[0]?.slice(0, 3)).toEqual(['1', 'TFR', 'my words']);
  });
});

describe('the word of the owner', () => {
  it('needs no note, and no note changes it later', async () => {
    const world = createWordsWorld(notes(1, REVIEW));
    await world.input(MEANING);
    await world.input({ op: 'confirm', word: 'TFR', meaning: 'the big review' });

    expect(await world.input(MEANING)).toMatchObject({ value: { done: 0 } });
    expect(rowsIn(world.files)).toEqual([['1', 'TFR', 'the big review', 'owner', 'you', '2026-12-20']]);
  });

  it('brings a word back that was ignored', async () => {
    const world = createWordsWorld(notes(3, REVIEW));
    await world.input(MEANING, { op: 'ignore', word: 'tfr' });
    expect(await world.refreshed()).toMatchObject({ words: 0, found: [] });
    await world.input({ op: 'confirm', word: 'TFR', meaning: 'the big review' });

    expect(await world.refreshed()).toMatchObject({ words: 1, found: [] });
  });

  it('an ignored word does not come back, also when the glossary has no line yet', async () => {
    const world = createWordsWorld(notes(3, 'the TFR'));
    await world.input({ op: 'ignore', word: 'TFR' });

    expect(await world.refreshed()).toMatchObject({ words: 0, found: [] });
    expect(await world.input({ op: 'ignore', word: 'tfr' })).toMatchObject({ value: { done: 1 } });
  });

  it('a question keeps the days of the other questions', async () => {
    const world = createWordsWorld({}, { texts: { [ASKED]: '{"version":1,"asked":{"okr":"2026-12-01"}}' } });

    expect(await world.input({ op: 'asked', word: 'Falcon' })).toMatchObject({ value: { words: 0, done: 1 } });
    expect(JSON.parse(textIn(world.files, ASKED))).toEqual({ version: 1, asked: { okr: '2026-12-01', falcon: '2026-12-20' } });
  });
});

describe('a full glossary', () => {
  const words = Array.from({ length: 200 }, (_, nr) => `W${nr}W`);
  const text = words.map((word, nr) => `${word} is mark ${nr}.`).join('\n');

  it('loses the word that nobody used for the longest time', async () => {
    const first = createWordsWorld(notes(1, text, undefined, 'Chats'));
    await first.input(...words.map((word, nr) => ({ op: 'meaning', word, meaning: `mark ${nr}`, note: 'Chats/0.md' })));
    const today = `${text.replace('W7W is mark 7.\n', '')}\nTFR is a technical file review`;
    const later = createWordsWorld(notes(1, today, '2026-12-21T08:00:00Z', 'Chats'), { now: '2026-12-21T12:00:00Z', texts: first.files.written });
    await later.refreshed();

    expect(await later.input({ ...MEANING, note: 'Chats/0.md' })).toMatchObject({ value: { words: 200, done: 1 } });
    const listed = rowsIn(later.files).map(([, word]) => word);
    expect(listed.filter((word = '') => ['W7W', 'W8W', 'TFR'].includes(word))).toEqual(['W8W', 'TFR']);
  });

  it('with only words of the owner takes no new one', async () => {
    const world = createWordsWorld({});
    await world.input(...words.map((word) => ({ op: 'confirm', word, meaning: 'mine' })));

    expect(await world.input({ op: 'confirm', word: 'TFR', meaning: 'x' })).toMatchObject(refusedWith('the list has 200 words of the owner: only the owner takes one out'));
  });
});

describe('a file that is not in order changes nothing', () => {
  const NOT_A_NOTE = 'operation 1: note must be the path of a note in Mailbox, Chats or Calendar of the copy';

  it.each([
    ['no operation', [], 'the file must be {"operations": [...]} with one operation or more'],
    ['no object', [7], 'operation 1: op must be meaning, confirm, ignore or asked'],
    ['another operation', [{ op: 'delete', word: 'TFR' }], 'operation 1: op must be meaning, confirm, ignore or asked'],
    ['no word', [MEANING, { op: 'ignore' }], 'operation 2: word must be a text of at most 40 letters'],
    ['an empty word', [{ op: 'asked', word: ' ' }], 'operation 1: word must be a text of at most 40 letters'],
    ['a long word', [{ op: 'ignore', word: 'x'.repeat(41) }], 'operation 1: word must be a text of at most 40 letters'],
    ['no meaning', [{ op: 'confirm', word: 'TFR' }], 'operation 1: meaning must be a text of at most 120 letters'],
    ['a long meaning', [{ ...MEANING, meaning: 'x'.repeat(121) }], 'operation 1: meaning must be a text of at most 120 letters'],
  ])('%s', async (_what, operations, message) => {
    const world = createWordsWorld(notes(1, REVIEW));

    expect(await world.input(...operations)).toEqual({ ok: false, error: { step: 'words', cause: 'invalid-operation', message } });
    expect(textIn(world.files, GLOSSARY)).toBe('');
  });

  it.each([undefined, 7, 'Mailbox/_meta/messages.jsonl', 'Notes/a.md', 'Mailbox/../../memory/profile.md', String.raw`Mailbox/..\..\a.md`, '/etc/Mailbox/a.md'])(
    'the note %s',
    async (note) => {
      expect(await createWordsWorld({}).input({ ...MEANING, note })).toMatchObject({ error: { cause: 'invalid-operation', message: NOT_A_NOTE } });
    }
  );

  it('takes a word of 40 letters and a meaning of 120', async () => {
    expect(await createWordsWorld({}).input({ op: 'confirm', word: 'x'.repeat(40), meaning: 'y'.repeat(120) })).toMatchObject({ value: { done: 1 } });
  });
});

describe('a step that fails', () => {
  const texts = { [OPS]: JSON.stringify({ operations: [{ op: 'asked', word: 'TFR' }] }) };

  it.each([OPS, ASKED, GLOSSARY])('stops when %s cannot be read', async (path) => {
    const { deps } = createWordsWorld({});
    const files = createFilesFake({ texts, failReadAt: [path] });
    const result = await applyWordsInput({ ...deps, files }, OPS);

    expect(result).toMatchObject({ ok: false, error: { step: 'words', cause: 'read-failed' } });
    expect(result.ok ? '' : result.error.message).toContain(path);
  });

  it('changes nothing when the day of the question cannot be written', async () => {
    const { deps } = createWordsWorld({});
    const operations = [
      { op: 'asked', word: 'TFR' },
      { op: 'confirm', word: 'OKR', meaning: 'goals' },
    ];
    const files = createFilesFake({ texts: { [OPS]: JSON.stringify({ operations }) }, failWriteAt: [ASKED] });

    expect(await applyWordsInput({ ...deps, files }, OPS)).toEqual({ ok: false, error: { step: 'words', cause: 'write-failed', message: `cannot write ${ASKED}` } });
    expect(files.written).toEqual({});
  });
});
