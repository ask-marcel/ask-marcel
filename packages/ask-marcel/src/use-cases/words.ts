import type { AskedWords } from '../domain/asked-words.ts';
import { dayBefore } from '../domain/calendar-day.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { RowBook } from '../domain/row-book.ts';
import { longFormOf } from '../domain/long-form.ts';
import { isSegment } from '../domain/machine-text.ts';
import { meaningProblem, plainNote, specialWords } from '../domain/special-words.ts';
import { LONGEST_MEANING } from '../domain/word-ops.ts';
import { isTechnicalFile } from '../domain/store-files.ts';
import { wordsAfter } from '../domain/word-list.ts';
import { updateTable } from './kept-table.ts';
import type { StepError } from './ports/step-error.ts';
import type { StoreFile } from './ports/store.ts';
import type { WordsDeps } from './words-place.ts';
import { GLOSSARY_TABLE, readAsked, STEP } from './words-place.ts';

// A word that is not in the glossary: in how many notes it is, and what it means with the note that says so. With no such note: the newest one.
export type FoundWord = { readonly word: string; readonly notes: number; readonly note: string; readonly meaning: string | null };
export type WordsSummary = {
  readonly file: string;
  readonly words: number;
  readonly left: number;
  readonly notes: number;
  // False: the owner was asked about a word today.
  readonly mayAsk: boolean;
  readonly found: ReadonlyArray<FoundWord>;
};

const FOLDERS = ['Mailbox', 'Chats', 'Calendar'];
// The notes that changed in this time, the newest first, and no more than this number of them.
const READ_DAYS = 14;
const MAX_NOTES = 1500;
// A word in fewer notes is not worth a line.
const MIN_NOTES = 3;
const MAX_FOUND = 20;
const LEAVE_DAYS = 90;
const ASK_AGAIN_DAYS = 30;

// A folder that is not there holds no note: the owner can leave a source out of the copy.
const newNotes = async ({ store, storeFolder, clock }: WordsDeps): Promise<Result<ReadonlyArray<StoreFile>, StepError>> => {
  const since = dayBefore(clock.now(), READ_DAYS);
  const all: StoreFile[] = [];
  for (const folder of FOLDERS) {
    const files = await store.listFiles(`${storeFolder}/${folder}`);
    if (!files.ok && files.error.kind !== 'not-found') return err({ step: STEP, cause: files.error.kind, message: files.error.message });
    const notes = files.ok ? files.value.filter(({ path, modifiedAt }) => path.endsWith('.md') && !isTechnicalFile(path) && modifiedAt >= since) : [];
    all.push(...notes.map((file) => ({ ...file, path: `${folder}/${file.path}` })));
  }
  return ok(all.toSorted((one, other) => other.modifiedAt.localeCompare(one.modifiedAt)).slice(0, MAX_NOTES));
};

// `notes` and `note`: where a person wrote the word. `day`: the newest day of the word, also in the text of a program.
// `lines`: the different lines with the word, up to a limit. Persons write each time another one, a program the same.
type Seen = { readonly word: string; readonly notes: number; readonly note: string; readonly day: string; readonly lines: ReadonlySet<string> };
const MAX_LINES = 20;

const textOf = async ({ files, storeFolder }: WordsDeps, note: string): Promise<string> => {
  const read = await files.readText(`${storeFolder}/${note}`);
  return plainNote(read.ok ? read.value : '');
};

// Each special word of the notes. A note that went away since the list was made is left out.
const seenWords = async (deps: WordsDeps, notes: ReadonlyArray<StoreFile>): Promise<ReadonlyMap<string, Seen>> => {
  const seen = new Map<string, Seen>();
  for (const { path, modifiedAt } of notes) {
    const words = specialWords(await textOf(deps, path));
    for (const [key, { word, lines }] of words) {
      const known = seen.get(key) ?? { word, notes: 0, note: path, day: modifiedAt.slice(0, 10), lines: new Set<string>() };
      const isFirst = known.notes === 0;
      if (lines.size === 0) seen.set(key, known);
      else seen.set(key, { ...known, ...(isFirst && { word, note: path }), notes: known.notes + 1, lines: new Set([...known.lines, ...lines].slice(0, MAX_LINES)) });
    }
  }
  return seen;
};

const unknownIn = (seen: ReadonlyMap<string, Seen>, { rows, gone }: RowBook, asked: AskedWords, askedSince: string): ReadonlyArray<FoundWord> => {
  const waiting = Object.keys(asked).filter((key) => (asked[key] ?? '') > askedSince);
  const known = new Set([...gone, ...rows.flatMap(({ keys }) => keys), ...waiting]);
  return [...seen]
    .filter(([key, { notes }]) => notes >= MIN_NOTES && !known.has(key) && !isSegment(key))
    .map(([, one]) => one)
    .toSorted((one, other) => other.lines.size - one.lines.size || other.notes - one.notes)
    .slice(0, MAX_FOUND)
    .map(({ word, notes, note }) => ({ word, notes, note, meaning: null }));
};

// The meaning of each word, and the note that has it: the newest of all the notes that explain it.
const explained = async (deps: WordsDeps, notes: ReadonlyArray<StoreFile>, words: ReadonlyArray<FoundWord>): Promise<ReadonlyArray<FoundWord>> => {
  const meanings = new Map<string, FoundWord>();
  for (const { path } of notes) {
    const open = words.filter(({ word }) => !meanings.has(word));
    if (open.length === 0) break;
    const text = await textOf(deps, path);
    for (const one of open) {
      const meaning = longFormOf(text, one.word);
      if (meaning !== undefined && meaning.length <= LONGEST_MEANING && meaningProblem(text, one.word, meaning) === undefined)
        meanings.set(one.word, { ...one, note: path, meaning });
    }
  }
  return words.map((one) => meanings.get(one.word) ?? one);
};

// Finds the special words of the new notes, and brings the glossary up to date. It adds no word: the run does that.
export const refreshWords = async (deps: WordsDeps): Promise<Result<WordsSummary, StepError>> => {
  const now = deps.clock.now();
  const [today, since] = [dayBefore(now, 0), dayBefore(now, LEAVE_DAYS)];
  const asked = await readAsked(deps);
  if (!asked.ok) return asked;
  const notes = await newNotes(deps);
  if (!notes.ok) return notes;
  const seen = await seenWords(deps, notes.value);
  const used = new Map([...seen].map(([key, { day }]) => [key, day]));
  const before = { rows: 0 };
  const updated = await updateTable({ files: deps.files, home: deps.home, spec: GLOSSARY_TABLE }, (book) => {
    before.rows = book.rows.length;
    return wordsAfter(book, used, { today, since });
  });
  if (!updated.ok) return updated;
  const { book } = updated.value;
  const found = await explained(deps, notes.value, unknownIn(seen, book, asked.value, dayBefore(now, ASK_AGAIN_DAYS)));
  const counts = { words: book.rows.length, left: before.rows - book.rows.length, notes: notes.value.length };
  deps.logger.info('words.counted', { ...counts, found: found.length });
  return ok({ file: `${deps.home}/${GLOSSARY_TABLE.file}`, ...counts, mayAsk: !Object.values(asked.value).includes(today), found });
};
