import type { AskedWords } from '../domain/asked-words.ts';
import { parseAsked } from '../domain/asked-words.ts';
import { GLOSSARY_COLUMNS, GLOSSARY_HEAD, glossaryKeysOf } from '../domain/glossary-table.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { TableSpec } from './kept-table.ts';
import type { Clock } from './ports/clock.ts';
import type { Files } from './ports/files.ts';
import type { Logger } from './ports/logger.ts';
import type { StepError } from './ports/step-error.ts';
import type { Store } from './ports/store.ts';

// `store`: the ask-marcel-office-sync store, read only.
export type WordsDeps = { readonly files: Files; readonly store: Store; readonly clock: Clock; readonly logger: Logger; readonly home: string; readonly storeFolder: string };

export const STEP = 'words';

export const GLOSSARY_TABLE: TableSpec = {
  step: STEP,
  file: 'memory/glossary.md',
  state: 'glossary-state.json',
  head: GLOSSARY_HEAD,
  columns: GLOSSARY_COLUMNS,
  keysOf: glossaryKeysOf,
};

export const askedPath = (home: string): string => `${home}/words-asked.json`;

export const readAsked = async ({ files, home }: WordsDeps): Promise<Result<AskedWords, StepError>> => {
  const text = await files.readText(askedPath(home));
  if (!text.ok) return text.error.kind === 'not-found' ? ok({}) : err({ step: STEP, cause: text.error.kind, message: text.error.message });
  const asked = parseAsked(text.value);
  return asked.ok ? asked : err({ step: STEP, cause: 'invalid-state', message: `cannot read ${askedPath(home)}: ${asked.error}. Nothing is changed` });
};
