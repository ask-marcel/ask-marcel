import type { Change } from '../domain/changes.ts';
import { changedTasksIn, isTaskNote } from '../domain/todo-rewrite.ts';
import type { RewriteDeps } from './group-rewrites.ts';
import { rewrittenItems } from './item-rewrites.ts';

// The notes of To Do tasks that the store update only wrote again: no row after the cursor says that the task changed,
// and its last change in To Do came before the cursor. When the program cannot tell, the note stays news.
export const rewrittenTasks = async (deps: RewriteDeps, changes: ReadonlyArray<Change>, cursor: number): Promise<ReadonlySet<string>> =>
  rewrittenItems(deps, changes, cursor, { isNote: isTaskNote, changedIn: changedTasksIn, isOld: ({ changedAt }) => changedAt !== undefined && changedAt < cursor });
