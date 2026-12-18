import type { ReadingKind } from './reading-kinds.ts';
import { isReadingKind } from './reading-kinds.ts';
import type { Result } from './result.ts';
import { err, ok } from './result.ts';

// The skip rules of the owner, `memory/reading-rules.md`: the only way that an item is not read. One table with the
// columns Kind, Match, Value and Why. A match is exact or "starts with", never a pattern, and the program applies it.

export type RuleMatch = 'from' | 'from domain' | 'subject starts' | 'folder' | 'chat' | 'path starts' | 'file type' | 'plugin';
export type ReadingRule = { readonly kind: ReadingKind; readonly match: RuleMatch; readonly value: string; readonly why: string };
export type RulesError = { readonly message: string };

// What a rule can see of an item. Each field is '' when the item has no such value.
export type RuleFacts = {
  readonly kind: ReadingKind;
  readonly from: string;
  readonly subject: string;
  readonly folder: string;
  readonly path: string;
  readonly chat: string;
  readonly file: string;
  readonly plugin: string;
};

export const MOST_RULES = 50;

const MATCHES_OF: Readonly<Record<ReadingKind, ReadonlyArray<RuleMatch>>> = {
  mail: ['from', 'from domain', 'subject starts', 'folder'],
  'group-mail': ['path starts'],
  chat: ['chat', 'path starts'],
  channel: ['path starts'],
  calendar: ['path starts'],
  task: ['path starts'],
  document: ['path starts', 'file type'],
  plugin: ['plugin'],
  other: ['path starts'],
};

const lower = (text: string): string => text.trim().toLowerCase();

const TESTS: Readonly<Record<RuleMatch, (facts: RuleFacts, value: string) => boolean>> = {
  from: (facts, value) => lower(facts.from) === lower(value),
  'from domain': (facts, value) => lower(facts.from).endsWith(`@${lower(value)}`),
  'subject starts': (facts, value) => lower(facts.subject).startsWith(lower(value)),
  folder: (facts, value) => lower(facts.folder) === lower(value),
  chat: (facts, value) => lower(facts.chat) === lower(value),
  'path starts': (facts, value) => lower(facts.path).startsWith(lower(value)),
  'file type': (facts, value) => lower(facts.file).endsWith(lower(value)),
  plugin: (facts, value) => lower(facts.plugin) === lower(value),
};

export const ruleName = (rule: ReadingRule): string => `${rule.kind} | ${rule.match} | ${rule.value}`;

// The first rule that matches the item, or undefined: then the item is read.
export const ruleFor = (rules: ReadonlyArray<ReadingRule>, facts: RuleFacts): ReadingRule | undefined =>
  rules.find((rule) => rule.kind === facts.kind && TESTS[rule.match](facts, rule.value));

const cellsOf = (line: string): ReadonlyArray<string> =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.replaceAll('`', '').trim());

const isDivider = (line: string): boolean => /^[\s|:-]+$/.test(line);

// A value that keeps no item of its kind: an empty path, a root, a type with no dot, a domain with an @.
const tooWide = (match: RuleMatch, value: string): boolean => {
  if (match === 'path starts') return value.replaceAll('/', '').trim() === '';
  if (match === 'file type') return !/^\.[a-z\d]+$/i.test(value);
  if (match === 'from domain') return value.includes('@') || !value.includes('.');
  return false;
};

const problemOf = (cells: ReadonlyArray<string>): string | undefined => {
  const [kind = '', match = '', value = '', why = ''] = cells;
  if (!isReadingKind(kind)) return `the kind "${kind}" is not a kind (mail, group-mail, chat, channel, calendar, task, document, plugin, other)`;
  if (!(MATCHES_OF[kind] as ReadonlyArray<string>).includes(match)) return `the match "${match}" is not a match of ${kind} (${MATCHES_OF[kind].join(', ')})`;
  if (value === '') return 'the value is empty';
  if (why === '') return 'the Why is empty: say why the owner does not want these items';
  return tooWide(match as RuleMatch, value) ? `the value "${value}" skips too much: a rule cannot skip a whole kind` : undefined;
};

const headerAt = (lines: ReadonlyArray<string>): number =>
  lines.findIndex((line) => {
    const names = cellsOf(line).map((cell) => cell.toLowerCase());
    return ['kind', 'match', 'value', 'why'].every((name, index) => names[index] === name);
  });

// The rules of the file. A file with no table has no rules. Each wrong row stops the parse, with its line number.
export const parseReadingRules = (text: string): Result<ReadonlyArray<ReadingRule>, RulesError> => {
  const lines = text.split(/\r?\n/);
  const start = headerAt(lines);
  if (start === -1) return ok([]);
  const end = lines.findIndex((line, index) => index > start && !line.includes('|'));
  const rows = lines.slice(start + 1, end === -1 ? lines.length : end).flatMap((line, index) => (isDivider(line) ? [] : { line: start + index + 2, cells: cellsOf(line) }));
  if (rows.length > MOST_RULES) return err({ message: `reading-rules.md has ${rows.length} rules: at most ${MOST_RULES}` });
  const wrong = rows.flatMap((row) => {
    const problem = problemOf(row.cells);
    return problem === undefined ? [] : `line ${row.line}: ${problem}`;
  });
  if (wrong.length > 0) return err({ message: `reading-rules.md: ${wrong.join('; ')}` });
  return ok(rows.map(({ cells }) => ({ kind: cells[0] as ReadingKind, match: cells[1] as RuleMatch, value: cells[2] ?? '', why: cells[3] ?? '' })));
};
