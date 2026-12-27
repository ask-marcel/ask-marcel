import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { createStoreFake } from '../test-helpers/store-fake.ts';
import { textIn } from '../test-helpers/table-world.ts';
import { ASKED, createWordsWorld, GLOSSARY, notes, rowsIn, STORE } from '../test-helpers/words-world.ts';
import { refreshWords } from './words.ts';

const HEAD = '| Nr | Word | Meaning | Source | Sure | Last used |\n|---|---|---|---|---|---|';
const MEANING = { op: 'meaning', word: 'TFR', meaning: 'Technical File Review', note: 'Mailbox/0.md' };
const REVIEW = 'the Technical File Review (TFR)';

describe('the words of the glossary', () => {
  it('a new workspace gets no word, and the log names none', async () => {
    const world = createWordsWorld(notes(3, 'the TFR'));

    expect(await world.refreshed()).toMatchObject({ file: GLOSSARY, words: 0, left: 0, mayAsk: true });
    expect(rowsIn(world.files)).toEqual([]);
    expect(world.deps.logger.calls).toEqual([{ level: 'info', event: 'words.counted', meta: { words: 0, left: 0, notes: 3, found: 1 } }]);
  });

  it('a word of the owner is not found again, and gets the day of its newest note', async () => {
    const world = createWordsWorld({ ...notes(3, 'the TFR', '2026-12-12T08:00:00Z'), 'Chats/a.md': { text: 'the TFR', at: '2026-12-15T08:00:00Z' } });
    await world.files.writeText(GLOSSARY, `${HEAD}\n|  | tfr | file review |  |  |  |\n|  | OKR | goals |  |  |  |\n`);

    expect(await world.refreshed()).toMatchObject({ words: 2, found: [] });
    expect(rowsIn(world.files)).toEqual([
      ['1', 'tfr', 'file review', '', 'you', '2026-12-15'],
      ['2', 'OKR', 'goals', '', 'you', '2026-12-20'],
    ]);
  });

  it('a word that no note has for 90 days leaves, a line of the owner stays', async () => {
    const world = createWordsWorld(notes(3, REVIEW));
    await world.input(MEANING, { op: 'confirm', word: 'OKR', meaning: 'goals' });
    const quiet = createWordsWorld({}, { now: '2027-03-20T12:00:00Z', texts: world.files.written });
    expect(await quiet.refreshed()).toMatchObject({ words: 2, left: 0 });
    const late = createWordsWorld({}, { now: '2027-03-21T12:00:00Z', texts: { ...world.files.written, ...quiet.files.written } });

    expect(await late.refreshed()).toMatchObject({ words: 1, left: 1 });
    expect(rowsIn(late.files).map(([, word]) => word)).toEqual(['OKR']);
  });

  it('a word that the owner took out does not come back', async () => {
    const world = createWordsWorld(notes(3, REVIEW));
    await world.input(MEANING);
    const lines = textIn(world.files, GLOSSARY).split('\n');
    await world.files.writeText(GLOSSARY, lines.filter((line) => !line.includes('| TFR |')).join('\n'));

    expect(await world.refreshed()).toMatchObject({ words: 0, found: [] });
    expect(await world.input(MEANING)).toMatchObject({ value: { words: 0, refused: [{ at: 1, why: 'the owner does not want this word' }] } });
  });

  it('a word that the owner was asked about waits 30 days, and one day has one question', async () => {
    const world = createWordsWorld(notes(3, 'the TFR'));
    await world.input({ op: 'asked', word: 'TFR' });
    expect(await world.refreshed()).toMatchObject({ mayAsk: false, found: [] });
    const later = async (now: string): Promise<unknown> => createWordsWorld(notes(3, 'the TFR', now), { now, texts: { [ASKED]: textIn(world.files, ASKED) } }).refreshed();

    expect(await later('2027-01-18T12:00:00Z')).toMatchObject({ mayAsk: true, found: [] });
    expect(await later('2027-01-19T12:00:00Z')).toMatchObject({ mayAsk: true, found: [{ word: 'TFR' }] });
  });
});

describe('a step that fails', () => {
  it.each([
    ['{', 'it is not a file of this version'],
    ['{"version":2,"asked":{}}', 'it is not a file of this version'],
    ['{"version":1,"asked":null}', 'it is not a file of this version'],
    ['{"version":1,"asked":7}', 'it is not a file of this version'],
    ['{"version":1,"asked":{"okr":"2026-12-01","tfr":7}}', 'a day is not a text'],
  ])('a file of the questions that is not in order stops it: %s', async (text, why) => {
    const world = createWordsWorld(notes(3, 'the TFR'), { texts: { [ASKED]: text } });
    const error = { step: 'words', cause: 'invalid-state', message: `cannot read ${ASKED}: ${why}. Nothing is changed` };

    expect(await world.refresh()).toEqual({ ok: false, error });
    expect(await world.input({ op: 'ignore', word: 'TFR' })).toEqual({ ok: false, error });
    expect(textIn(world.files, GLOSSARY)).toBe('');
  });

  it.each([ASKED, GLOSSARY])('stops when %s cannot be read', async (path) => {
    const { deps } = createWordsWorld(notes(3, 'the TFR'));
    const result = await refreshWords({ ...deps, files: createFilesFake({ failReadAt: [path] }) });

    expect(result).toMatchObject({ ok: false, error: { step: 'words', cause: 'read-failed' } });
    expect(result.ok ? '' : result.error.message).toContain(path);
  });

  it('stops when the folder of the copy cannot be read: no word leaves', async () => {
    const { deps, files } = createWordsWorld(notes(3, 'the TFR'));
    const store = createStoreFake({ failListWith: { kind: 'read-failed', path: STORE, message: 'the disk is gone' } });

    expect(await refreshWords({ ...deps, store })).toEqual({ ok: false, error: { step: 'words', cause: 'read-failed', message: 'the disk is gone' } });
    expect(files.written).not.toHaveProperty([GLOSSARY]);
  });
});
