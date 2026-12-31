import { expect, it } from 'bun:test';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { NO_TEXT } from '../test-helpers/page-world.ts';
import type { OldWords } from './old-plan-words.ts';
import { oldPlanWords } from './old-plan-words.ts';

const [HOME, STAMP] = ['work/.marcel', '2026-12-07T07-00-00Z'];
const FOLDER = `${HOME}/runs/${STAMP}`;
const [FRIDAY, THURSDAY] = ['2026-12-04T07-00-00Z', '2026-12-03T07-00-00Z'];
const saying = (summary: string): string => JSON.stringify({ summary });
const OLD = saying('The offer is due today.');
const WORDS = ['summary: "The offer is due today"'];

const filesWith = (texts: Readonly<Record<string, string>>, isNewDay = true, seed: FilesFakeSeed = {}): FilesFake =>
  createFilesFake({
    ...seed,
    entries: { [`${HOME}/runs`]: ['notes', THURSDAY, ...Object.keys(texts), STAMP].map((name) => ({ name, isFolder: true, modifiedAt: '' })) },
    texts: {
      [`${FOLDER}/changes-summary.json`]: JSON.stringify(isNewDay ? { dueItems: [1] } : {}),
      [`${FOLDER}/plan-text.json`]: OLD,
      ...Object.fromEntries(Object.entries(texts).map(([name, text]) => [`${HOME}/runs/${name}/plan-text.json`, text])),
    },
  });
const lookAt = async (files: FilesFake, { summary = 'The offer is due today.', zone = 'UTC' } = {}): Promise<OldWords> =>
  oldPlanWords(files, HOME, { folder: FOLDER, text: { ...NO_TEXT, summary }, zone, today: '2026-12-07' });

it('a plan of a new day with no news is refused one time for the words of an earlier day, and then it passes with their names', async () => {
  const files = filesWith({ [FRIDAY]: OLD });
  const { problem, words } = await lookAt(files);

  expect(words).toBeUndefined();
  expect(problem).toStartWith('these words are of the plan of 2026-12-04: summary: "The offer is due today". Write them new for today');
  expect(await lookAt(files)).toEqual({ words: WORDS });
  expect(await lookAt(files, { summary: 'The offer is late since 2026-12-04.' })).toEqual({});
});

it('new words, or a run with news, are never refused, and keep the one refusal', async () => {
  const files = filesWith({ [FRIDAY]: OLD });

  expect(await lookAt(files, { summary: 'The offer is late since 2026-12-04.' })).toEqual({});
  expect(files.written).not.toHaveProperty(`${FOLDER}/old-words.json`);
  expect(await lookAt(filesWith({ [FRIDAY]: OLD }, false))).toEqual({});
});

it('with a disk that keeps no note, the plan passes at once: the same refusal would come for ever', async () => {
  expect(await lookAt(filesWith({ [FRIDAY]: OLD }, true, { failWriteAt: [`${FOLDER}/old-words.json`] }))).toEqual({ words: WORDS });
});

const partsOf = (count: number): string => Array.from({ length: count }, (_, at) => `Part ${String(at + 1)} is due today.`).join(' ');
const problemFor = async (summary: string): Promise<string | undefined> => {
  const { problem } = await lookAt(filesWith({ [FRIDAY]: saying(summary) }), { summary });
  return problem;
};

it('names ten at most, and counts the rest', async () => {
  const ten = await problemFor(partsOf(10));
  const twelve = await problemFor(partsOf(12));

  expect(ten).toContain('"Part 10 is due today". Write');
  expect(twelve).toContain('"Part 10 is due today", and 2 more. Write');
});

it('only the newest text of an earlier day that can be read counts, and never the one of this run', async () => {
  expect(await lookAt(filesWith({}))).toEqual({});
  const other = filesWith({ [THURSDAY]: OLD, [FRIDAY]: saying('Another day.') });
  expect(await lookAt(other)).toEqual({});
  const older = await lookAt(filesWith({ [THURSDAY]: OLD, [FRIDAY]: 'not json' }));
  expect(older.problem).toContain('2026-12-03');

  // 23:30 in UTC is the next morning in Shanghai: that run is of today there.
  const night = { '2026-12-06T23-30-00Z': OLD };
  const inUtc = await lookAt(filesWith(night));
  expect(inUtc.problem).toContain('2026-12-06');
  expect(await lookAt(filesWith(night), { zone: 'Asia/Shanghai' })).toEqual({});
});
