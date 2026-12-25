import { renderItemBook } from '../domain/items.ts';
import type { Result } from '../domain/result.ts';
import { err, ok } from '../domain/result.ts';
import type { DayFix } from '../domain/task-days.ts';
import { correctedDaysIn, fixDays } from '../domain/task-days.ts';
import type { Alone } from './alone.ts';
import type { RewriteDeps } from './group-rewrites.ts';
import { changeTextsAfter } from './group-rewrites.ts';
import { itemsPath, readItemBook } from './items.ts';
import type { StepError } from './ports/step-error.ts';

// `aloneOnItems` keeps this change and an `items --input` of the same moment apart.
export type TaskDayDeps = RewriteDeps & { readonly home: string; readonly aloneOnItems?: Alone };

const correctBook = async (deps: TaskDayDeps, days: ReturnType<typeof correctedDaysIn>): Promise<Result<ReadonlyArray<DayFix>, StepError>> => {
  const book = await readItemBook(deps.files, deps.home);
  if (!book.ok) return book;
  const fixed = fixDays(book.value, days);
  const text = renderItemBook(fixed.book);
  if (text === renderItemBook(book.value)) return ok(fixed.fixes);
  const written = await deps.files.writeText(itemsPath(deps.home), text);
  return written.ok ? ok(fixed.fixes) : err({ step: 'items', cause: written.error.kind, message: written.error.message });
};

// Gives the items the due days that the store update corrected after the cursor. A second look at the same rows gives
// the same fixes and writes nothing. An item file that cannot be read or written stops the run: the cursor stays, and the next
// run corrects the days.
export const correctTaskDays = async (deps: TaskDayDeps, cursor: number): Promise<Result<ReadonlyArray<DayFix>, StepError>> => {
  const days = ((await changeTextsAfter(deps, cursor)) ?? []).flatMap((text) => correctedDaysIn(text));
  if (days.length === 0) return ok([]);
  const correct = async (): Promise<Result<ReadonlyArray<DayFix>, StepError>> => correctBook(deps, days);
  return deps.aloneOnItems === undefined ? correct() : deps.aloneOnItems(correct);
};
