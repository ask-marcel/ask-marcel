import type { CleanUp } from './clean-up.ts';
import type { FirstPage } from './first-page.ts';
import type { PlanText } from './plan-text.ts';

// The plan of a new day with no news starts from the text of an earlier day. "The offer is due today" was true on that day only, so such
// a sentence may not come again as it was, and the summary may not either. The plan is in the language of the owner: the names of the
// days come from the language data of the program, for the languages of this list, and only in their full form ("Sat" is also a word).
const LANGUAGES = ['en', 'fr', 'de', 'es', 'it', 'pt', 'nl', 'pl', 'zh', 'ja', 'ko'];
const A_WEEK = Array.from({ length: 7 }, (_, at) => new Date(Date.UTC(2026, 0, 4 + at)));

const namesIn = (language: string): ReadonlyArray<string> => {
  const near = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
  const weekday = new Intl.DateTimeFormat(language, { weekday: 'long', timeZone: 'UTC' });
  return [...[-1, 0, 1].map((days) => near.format(days, 'day')), ...A_WEEK.map((day) => weekday.format(day))];
};
// The words of a text with one space around each, so that a name inside a longer word is not found.
const wordsOf = (text: string): string =>
  ` ${text
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()} `;
// Chinese, Japanese and Korean put no space around a word, or add an ending to it.
const hasNoSpaces = (name: string): boolean => /[\p{sc=Han}\p{sc=Hira}\p{sc=Hang}]/u.test(name);
const dayNames = (): ReadonlyArray<string> => LANGUAGES.flatMap((language) => namesIn(language)).map((name) => (hasNoSpaces(name) ? name : wordsOf(name)));

const sentencesOf = (text = ''): ReadonlyArray<string> =>
  text
    .split(/[.!?。！？\n]/u)
    .map((sentence) =>
      sentence
        .replaceAll(/\s+/g, ' ')
        .replace(/^[^\p{L}\p{N}]+/u, '')
        .trim()
    )
    .filter((sentence) => wordsOf(sentence) !== '  ');

const NO_MOVES: Pick<CleanUp, 'moves' | 'otherMoves'> = { moves: [], otherMoves: [] };
const NO_ROWS: FirstPage = { now: [], decide: [], notes: [], team: [] };

// Each field with its free texts. Not here: the names of folders, meetings and people, and the sections of the plugins, whose files decide
// on their words.
const textsOf = ({
  summary,
  needToKnow,
  doneSinceLastPlan,
  learned,
  fyi,
  rows,
  meetingNotes,
  sections,
  cleanUp,
  firstPage,
}: PlanText): ReadonlyArray<readonly [string, ReadonlyArray<string | undefined>]> => {
  const { moves, otherMoves } = cleanUp ?? NO_MOVES;
  const { now, decide, notes, team } = firstPage ?? NO_ROWS;
  return [
    ['summary', [summary]],
    ['needToKnow', needToKnow],
    ['doneSinceLastPlan', doneSinceLastPlan],
    ['learned', learned],
    ['fyi', fyi],
    ['rows', rows.map(({ text }) => text)],
    ['meetingNotes', Object.values(meetingNotes)],
    ['sections', sections.filter(({ plugin = '' }) => plugin === '').map(({ body }) => body)],
    ['cleanUp', [...moves, ...otherMoves].map((move) => move.summary)],
    ['firstPage', [...[...now, ...notes, ...team].map(({ text }) => text), ...decide.flatMap(({ text, advice }) => [text, advice])]],
  ];
};

// Each sentence of `now` that the earlier text has too and that names a day, with its field in front. Also the whole summary when it is the
// same, and each sentence of what was done since the last plan. Two sentences are the same when their words are, whatever stands between.
export const copiedWords = (now: PlanText, before: PlanText): ReadonlyArray<string> => {
  const names = dayNames();
  const namesDay = (sentence: string): boolean => names.some((name) => (hasNoSpaces(name) ? sentence : wordsOf(sentence)).includes(name));
  const old = new Set(textsOf(before).flatMap(([, texts]) => texts.flatMap((text) => sentencesOf(text)).map((sentence) => wordsOf(sentence))));
  const whole = new Set(['doneSinceLastPlan', ...(wordsOf(now.summary) === wordsOf(before.summary) ? ['summary'] : [])]);
  const found = textsOf(now).flatMap(([field, texts]) => texts.flatMap((text) => sentencesOf(text)).map((sentence) => ({ field, sentence })));
  const copied = found.filter(({ field, sentence }) => old.has(wordsOf(sentence)) && (whole.has(field) || namesDay(sentence)));
  return [...new Set(copied.map(({ field, sentence }) => `${field}: "${sentence}"`))];
};
