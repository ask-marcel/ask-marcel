import type { Result } from '../domain/result.ts';
import type { StepError } from '../use-cases/ports/step-error.ts';
import type { WordsSummary } from '../use-cases/words.ts';
import { refreshWords } from '../use-cases/words.ts';
import type { WordsInputSummary } from '../use-cases/words-input.ts';
import { applyWordsInput } from '../use-cases/words-input.ts';
import type { WordsDeps } from '../use-cases/words-place.ts';
import { createClockFake } from './clock-fake.ts';
import type { FilesFake } from './files-fake.ts';
import { createFilesFake } from './files-fake.ts';
import type { LoggerFake } from './logger-fake.ts';
import { createLoggerFake } from './logger-fake.ts';
import { createStoreFake } from './store-fake.ts';
import { HOME, textIn } from './table-world.ts';

// A copy with notes, and the glossary of the workspace.
export const STORE = `${HOME}/store`;
export const GLOSSARY = `${HOME}/memory/glossary.md`;
export const ASKED = `${HOME}/words-asked.json`;
export const OPS = '/work/words.json';
export const NOW = '2026-12-20T12:00:00Z';

type Note = { readonly text: string; readonly at: string };
export type Notes = Readonly<Record<string, Note>>;
export const notes = (count: number, text: string, at = '2026-12-18T08:00:00Z', folder = 'Mailbox'): Notes =>
  Object.fromEntries(Array.from({ length: count }, (_, nr) => [`${folder}/${nr}.md`, { text, at }]));

export type WordsWorld = {
  readonly files: FilesFake;
  readonly deps: WordsDeps & { readonly logger: LoggerFake };
  readonly refresh: () => Promise<Result<WordsSummary, StepError>>;
  readonly refreshed: () => Promise<WordsSummary>;
  readonly input: (...operations: ReadonlyArray<unknown>) => Promise<Result<WordsInputSummary, StepError>>;
};

export const createWordsWorld = (seed: Notes, { now = NOW, texts = {} }: { readonly now?: string; readonly texts?: Readonly<Record<string, string>> } = {}): WordsWorld => {
  const all = Object.entries(seed);
  const files = createFilesFake({ texts: { ...texts, ...Object.fromEntries(all.map(([path, { text }]) => [`${STORE}/${path}`, text])) } });
  const inFolder = (folder: string): ReadonlyArray<{ path: string; modifiedAt: string }> =>
    all.filter(([path]) => path.startsWith(`${folder}/`)).map(([path, { at }]) => ({ path: path.slice(folder.length + 1), modifiedAt: at }));
  const outputs = Object.fromEntries(['Mailbox', 'Chats', 'Calendar'].map((folder) => [`${STORE}/${folder}`, inFolder(folder)]));
  const deps = { files, store: createStoreFake({ outputs }), clock: createClockFake(now, 0), logger: createLoggerFake(), home: HOME, storeFolder: STORE };
  const refresh = async (): Promise<Result<WordsSummary, StepError>> => refreshWords(deps);
  return {
    files,
    deps,
    refresh,
    refreshed: async () => {
      const done = await refresh();
      if (!done.ok) throw new Error(done.error.message);
      return done.value;
    },
    input: async (...operations) => {
      await files.writeText(OPS, JSON.stringify({ operations }));
      return applyWordsInput(deps, OPS);
    },
  };
};

const cellsOf = (line: string): ReadonlyArray<string> =>
  line
    .split('|')
    .slice(1, -1)
    .map((cell) => cell.trim());
// The cells of each row of the glossary.
export const rowsIn = (files: FilesFake): ReadonlyArray<ReadonlyArray<string>> =>
  textIn(files, GLOSSARY)
    .split('\n')
    .filter((line) => /^\| \d/.test(line))
    .map((line) => cellsOf(line));
