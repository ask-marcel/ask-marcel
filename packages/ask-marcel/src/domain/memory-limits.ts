// The size limits of the files that a run reads at its start (the owner's numbers, 30 Nov 2026).
// Bytes for the text files, so that one measure holds for all. folder-rules keeps its limit of 50 lines.
const KB = 1024;

export type SizeUnit = 'bytes' | 'lines' | 'rows';
type Limit = { readonly file: string; readonly limit: number; readonly unit: SizeUnit };

export const MEMORY_LIMITS: ReadonlyArray<Limit> = [
  { file: 'folder-rules.md', limit: 50, unit: 'lines' },
  { file: 'feedback.md', limit: 12 * KB, unit: 'bytes' },
  { file: 'mail-style.md', limit: 10 * KB, unit: 'bytes' },
  { file: 'profile.md', limit: 3 * KB, unit: 'bytes' },
  { file: 'follow-ups.md', limit: 8 * KB, unit: 'bytes' },
  { file: 'decisions.md', limit: 8 * KB, unit: 'bytes' },
  { file: 'key-dates.md', limit: 6 * KB, unit: 'bytes' },
  // The people and the words of the company: the owner said yes to these numbers on 27 Dec 2026.
  { file: 'people.md', limit: 150, unit: 'rows' },
  { file: 'people.md', limit: 24 * KB, unit: 'bytes' },
  { file: 'glossary.md', limit: 200, unit: 'rows' },
  { file: 'glossary.md', limit: 16 * KB, unit: 'bytes' },
];
const PLUGIN_FILE_LIMIT = 5 * KB;
const PLUGINS_TOTAL_LIMIT = 50 * KB;

export type OverLimit = { readonly file: string; readonly size: number; readonly limit: number; readonly unit: SizeUnit };

export const bytesOf = (text: string): number => new TextEncoder().encode(text).length;

// A line counts when it holds a character that is not a space. The rows of a table are its lines without the header and its rule.
const SIZES: Readonly<Record<SizeUnit, (text: string) => number>> = {
  bytes: bytesOf,
  lines: (text) => text.split('\n').filter((line) => /\S/.test(line)).length,
  rows: (text) => Math.max(0, text.split('\n').filter((line) => line.trimStart().startsWith('|')).length - 2),
};
const sizeOf = (text: string, unit: SizeUnit): number => SIZES[unit](text);

const over = (file: string, size: number, limit: number, unit: SizeUnit): ReadonlyArray<OverLimit> => (size > limit ? [{ file, size, limit, unit }] : []);

export const overLimitOf = (limit: Limit, text: string): ReadonlyArray<OverLimit> => over(limit.file, sizeOf(text, limit.unit), limit.limit, limit.unit);

// Each plugin file over 5 KB, then the total of the plugin files over 50 KB: the run reads them all at its start.
export const pluginsOverLimit = (plugins: ReadonlyArray<{ readonly name: string; readonly text: string }>): ReadonlyArray<OverLimit> => {
  const sizes = plugins.map(({ name, text }) => ({ name, size: bytesOf(text) }));
  const total = sizes.reduce((sum, { size }) => sum + size, 0);
  return [...sizes.flatMap(({ name, size }) => over(`plugins/${name}`, size, PLUGIN_FILE_LIMIT, 'bytes')), ...over('plugins', total, PLUGINS_TOTAL_LIMIT, 'bytes')];
};
