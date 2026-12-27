import type { AskedWords } from '../domain/asked-words.ts';
import { dayBefore } from '../domain/calendar-day.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { RowBook } from '../domain/row-book.ts';
import { longFormOf, plainNote, specialWords } from '../domain/special-words.ts';
import { wordsAfter } from '../domain/word-list.ts';
import { updateTable } from './kept-table.ts';
import type { StepError } from './ports/step-error.ts';
import type { StoreFile } from './ports/store.ts';
import type { WordsDeps } from './words-place.ts';
import { GLOSSARY_TABLE, readAsked, STEP } from './words-place.ts';

// A word that is not in the glossary: in how many notes it is, the newest one, and its long form when a note gives it.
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
    const notes = files.ok ? files.value.filter(({ path, modifiedAt }) => path.endsWith('.md') && modifiedAt >= since) : [];
    all.push(...notes.map((file) => ({ ...file, path: `${folder}/${file.path}` })));
  }
  return ok(all.toSorted((one, other) => other.modifiedAt.localeCompare(one.modifiedAt)).slice(0, MAX_NOTES));
};

type Seen = FoundWord & { readonly day: string };

// Each special word of the notes. A note that went away since the list was made is left out.
const seenWords = async ({ files, storeFolder }: WordsDeps, notes: ReadonlyArray<StoreFile>): Promise<ReadonlyMap<string, Seen>> => {
  const seen = new Map<string, Seen>();
  for (const { path, modifiedAt } of notes) {
    const read = await files.readText(`${storeFolder}/${path}`);
    const text = plainNote(read.ok ? read.value : '');
    for (const [key, word] of specialWords(text)) {
      const known = seen.get(key) ?? { word, notes: 0, note: path, meaning: null, day: modifiedAt.slice(0, 10) };
      seen.set(key, { ...known, notes: known.notes + 1, meaning: known.meaning ?? longFormOf(text, word) ?? null });
    }
  }
  return seen;
};

const foundIn = (seen: ReadonlyMap<string, Seen>, { rows, gone }: RowBook, asked: AskedWords, askedSince: string): ReadonlyArray<FoundWord> => {
  const waiting = Object.keys(asked).filter((key) => (asked[key] ?? '') > askedSince);
  const known = new Set([...gone, ...rows.flatMap(({ keys }) => keys), ...waiting]);
  return [...seen]
    .filter(([key, { notes }]) => notes >= MIN_NOTES && !known.has(key))
    .map(([, { word, notes, note, meaning }]) => ({ word, notes, note, meaning }))
    .toSorted((one, other) => other.notes - one.notes)
    .slice(0, MAX_FOUND);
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
  const found = foundIn(seen, book, asked.value, dayBefore(now, ASK_AGAIN_DAYS));
  const counts = { words: book.rows.length, left: before.rows - book.rows.length, notes: notes.value.length };
  deps.logger.info('words.counted', { ...counts, found: found.length });
  return ok({ file: `${deps.home}/${GLOSSARY_TABLE.file}`, ...counts, mayAsk: !Object.values(asked.value).includes(today), found });
};
