import type { MemoryPlan, MemoryRule, RowMove } from '../domain/memory-tidy.ts';
import { MEMORY_TABLES, planMemory } from '../domain/memory-tidy.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { Files } from './ports/files.ts';
import type { StepError } from './ports/step-error.ts';
import { writeFiles } from './write-files.ts';

export type MovedRows = { readonly file: string; readonly to: string; readonly rows: number };
export type UnreadRow = { readonly file: string; readonly row: string };
export type MemoryTidied = { readonly moved: ReadonlyArray<MovedRows>; readonly unreadRows: ReadonlyArray<UnreadRow> };

const NOTHING: MemoryTidied = { moved: [], unreadRows: [] };

const monthsOf = (moves: ReadonlyArray<RowMove>): ReadonlyArray<string> => [...new Set(moves.map((move) => move.month))];

// An archive month that exists gets the rows at its end. A new one starts with the table header of the active file.
const archiveText = async (files: Files, path: string, plan: MemoryPlan, rows: ReadonlyArray<string>): Promise<string> => {
  const existing = await files.readText(path);
  return `${existing.ok ? existing.value : plan.head}${rows.join('\n')}\n`;
};

// The archive files are written first and the active file last: a stop leaves the row in the active file.
const moveRows = async (files: Files, home: string, file: string, plan: MemoryPlan): Promise<Result<MemoryTidied, StepError>> => {
  const months = monthsOf(plan.moves);
  const rowsOf = (month: string): ReadonlyArray<string> => plan.moves.filter((move) => move.month === month).map((move) => move.row);
  const archives = months.map((month) => [`memory/archive/${month}/${file}`, rowsOf(month)] as const);
  const writes = await Promise.all(archives.map(async ([to, rows]) => [`${home}/${to}`, await archiveText(files, `${home}/${to}`, plan, rows)] as const));
  const written = await writeFiles(files, 'tidyMemory', [...writes, [`${home}/memory/${file}`, plan.kept]]);
  if (!written.ok) return written;
  return ok({ moved: archives.map(([to, rows]) => ({ file, to, rows: rows.length })), unreadRows: plan.unread.map((row) => ({ file, row })) });
};

const tidyFile = async (files: Files, home: string, [file, rule]: readonly [string, MemoryRule], now: Date): Promise<Result<MemoryTidied, StepError>> => {
  const text = await files.readText(`${home}/memory/${file}`);
  if (!text.ok) return text.error.kind === 'not-found' ? ok(NOTHING) : err({ step: 'tidyMemory', cause: text.error.kind, message: text.error.message });
  const plan = planMemory(rule, text.value, now);
  if (plan.moves.length === 0) return ok({ moved: [], unreadRows: plan.unread.map((row) => ({ file, row })) });
  return moveRows(files, home, file, plan);
};

// The three dated tables, one after the other. A failure stops the rest.
export const tidyMemory = async (files: Files, home: string, now: Date): Promise<Result<MemoryTidied, StepError>> => {
  const all: MemoryTidied[] = [];
  for (const table of Object.entries(MEMORY_TABLES)) {
    const tidied = await tidyFile(files, home, table, now);
    if (!tidied.ok) return tidied;
    all.push(tidied.value);
  }
  return ok({ moved: all.flatMap((one) => one.moved), unreadRows: all.flatMap((one) => one.unreadRows) });
};
