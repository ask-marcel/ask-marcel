import type { Cells } from './sure-table.ts';

// `memory/glossary.md`: what the words of the company mean, one row for each word.

export const GLOSSARY_COLUMNS = ['Nr', 'Word', 'Meaning', 'Source', 'Sure', 'Last used'] as const;

export const GLOSSARY_HEAD = [
  '# Glossary',
  '',
  'What the words of the company mean. At most 200 words and 16 KB. Ask Marcel keeps this file.',
  'You can change, add or delete a line: Ask Marcel never writes over your words, and a word that you delete does not come back.',
  'On a new line, leave Nr empty. Keep the names of the columns.',
].join('\n');

// "TFR" and "tfr" are one word here.
export const glossaryKeysOf = (cells: Cells): ReadonlyArray<string> => {
  const word = (cells['Word'] ?? '').normalize('NFC').toLowerCase();
  return word === '' ? [] : [word];
};
