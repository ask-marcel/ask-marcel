import type { Cells } from '../domain/sure-table.ts';
import { HOME } from './backup-world.ts';
import { createFilesFake } from './files-fake.ts';
import { add, FILE, HOME as TABLES_HOME, JANE, ROBIN, run, STATE, textIn, WORDS } from './table-world.ts';

// The two memory tables with the records of the program, as the program writes them, in the work folder of a backup.
export const TABLE = `${HOME}/memory/people.md`;
export const RECORD = `${HOME}/people-state.json`;
export const WORDS_RECORD = `${HOME}/glossary-state.json`;
export const APART = `${HOME}/people-apart.json`;
export const NO_JOIN = '{\n  "version": 1,\n  "pairs": [\n    [\n      "kim@contoso.example",\n      "kim@fabrikam.example"\n    ]\n  ]\n}\n';

export type Kept = { readonly table: string; readonly record: string };
export const peopleKept = async (...rows: ReadonlyArray<Cells>): Promise<Kept> => {
  const files = createFilesFake();
  await run(files, (book) => add(book, ...rows));
  return { table: textIn(files, FILE), record: textIn(files, STATE) };
};
export const wordsKept = async (): Promise<Kept> => {
  const files = createFilesFake();
  await run(files, (book) => add(book, { Term: 'Falcon', Sure: 'yes' }), WORDS);
  return { table: textIn(files, `${TABLES_HOME}/${WORDS.file}`), record: textIn(files, `${TABLES_HOME}/${WORDS.state}`) };
};

// By their paths in a zip.
export const recordTexts = async (): Promise<Readonly<Record<string, string>>> => {
  const [people, words] = [await peopleKept(ROBIN, JANE), await wordsKept()];
  return {
    'memory/people.md': people.table,
    'people-state.json': people.record,
    'memory/glossary.md': words.table,
    'glossary-state.json': words.record,
    'people-apart.json': NO_JOIN,
  };
};
export const inHome = (texts: Readonly<Record<string, string>>): Readonly<Record<string, string>> =>
  Object.fromEntries(Object.entries(texts).map(([path, text]) => [`${HOME}/${path}`, text]));
