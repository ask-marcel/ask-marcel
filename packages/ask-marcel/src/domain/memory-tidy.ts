import { dayBefore, isDay } from './calendar-day.ts';

// What `tidy` does with each row of a memory table (formats of `skill/references/memory.md`).
export type MemoryRule = { readonly column: string; readonly closed: boolean; readonly days: number };
// No verdict: the row stays.
type Verdict = { readonly kind: 'unread' } | { readonly kind: 'move'; readonly month: string };

export const MEMORY_TABLES: Readonly<Record<string, MemoryRule>> = {
  'decisions.md': { column: 'Date', closed: false, days: 30 },
  'follow-ups.md': { column: 'State', closed: true, days: 0 },
  'key-dates.md': { column: 'Date', closed: false, days: 7 },
};

export type RowMove = { readonly month: string; readonly row: string };
export type MemoryPlan = { readonly head: string; readonly kept: string; readonly moves: ReadonlyArray<RowMove>; readonly unread: ReadonlyArray<string> };

const UNREAD: Verdict = { kind: 'unread' };
const CLOSED = 'closed ';

// The cells of a table line, with the empty cells outside the first and the last `|`: the indexes of the header and of the rows match.
const cellsOf = (line: string): ReadonlyArray<string> => line.split('|').map((cell) => cell.trim());

const moveOrUnread = (day: string): Verdict => (isDay(day) ? { kind: 'move', month: day.slice(0, 7) } : UNREAD);

// A decision or a key date moves when its day is older than the limit. A follow-up moves on the day it closes.
const verdictOf = (rule: MemoryRule, value: string, now: Date): Verdict | undefined => {
  if (rule.closed) return value.startsWith(CLOSED) ? moveOrUnread(value.slice(CLOSED.length)) : undefined;
  return isDay(value) && value >= dayBefore(now, rule.days) ? undefined : moveOrUnread(value);
};

// The table is the first line that starts with `|` (the header), its separator line, then the rows.
export type Table = { readonly lines: ReadonlyArray<string>; readonly headerAt: number; readonly columns: ReadonlyArray<string>; readonly rows: ReadonlyArray<string> };

// The table of a memory file: the first line that starts with `|` (the header), its separator line, then the rows.
export const tableOf = (text: string): Table | undefined => {
  const lines = text.split('\n');
  const headerAt = lines.findIndex((line) => line.startsWith('|'));
  if (headerAt === -1) return undefined;
  return { lines, headerAt, columns: cellsOf(lines[headerAt]), rows: lines.slice(headerAt + 2).filter((line) => line.startsWith('|')) };
};

// The cell of a row in a column. A row with fewer cells, or a column that is not there, gives no day and no state.
export const cellOf = (table: Table, row: string, column: string): string => {
  const cells: ReadonlyArray<string | undefined> = cellsOf(row);
  return String(cells[table.columns.indexOf(column)]);
};

export const planMemory = (rule: MemoryRule, text: string, now: Date): MemoryPlan => {
  const table = tableOf(text);
  if (table === undefined) return { head: '', kept: text, moves: [], unread: [] };
  const { lines, headerAt, rows } = table;
  const judged = rows.map((row) => ({ row, verdict: verdictOf(rule, cellOf(table, row, rule.column), now) }));
  const moves = judged.flatMap(({ row, verdict }) => (verdict?.kind === 'move' ? { month: verdict.month, row } : []));
  const moved = new Set(moves.map((move) => move.row));
  return {
    head: `${lines.slice(headerAt, headerAt + 2).join('\n')}\n`,
    kept: lines.filter((line) => !moved.has(line)).join('\n'),
    moves,
    unread: judged.flatMap(({ row, verdict }) => (verdict?.kind === 'unread' ? row : [])),
  };
};
