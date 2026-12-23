import { idKey } from './id-key.ts';
import type { Result } from './result.ts';
import { err, ok } from './result.ts';

// One line of `Mailbox/_meta/threads.jsonl` of ask-marcel-office-sync: the thread id (the key of the thread in the change file) and the
// conversations of the thread.
export type ThreadRow = { readonly threadId: string; readonly conversationIds: ReadonlyArray<string> };

const NO_SPACE = /^\S+$/;
const HEADER = '# The mail threads that have a context file: the prune keeps them. Written by ask-marcel collect.';

const rowOf = (line: string): ThreadRow | undefined => {
  try {
    const row = JSON.parse(line) as { readonly thread_id?: unknown; readonly conversation_ids?: unknown };
    const ids = row.conversation_ids;
    if (typeof row.thread_id !== 'string' || !NO_SPACE.test(row.thread_id) || !Array.isArray(ids) || ids.some((id) => typeof id !== 'string')) return undefined;
    return { threadId: row.thread_id, conversationIds: ids };
  } catch {
    return undefined;
  }
};

// Each line must be a thread: a line that cannot be read stops the list, so that no prune deletes a thread to keep.
export const threadRowsOf = (text: string): Result<ReadonlyArray<ThreadRow>, { readonly line: number }> => {
  const rows: ThreadRow[] = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (line.trim() === '') continue;
    const row = rowOf(line);
    if (row === undefined) return err({ line: index + 1 });
    rows.push(row);
  }
  return ok(rows);
};

// The keep list that ask-marcel-office-sync reads at each prune: one line `mailbox<TAB>Mailbox<TAB><thread id>` for each thread with a
// context file (`<idKey(conversationId)>.md`).
export const keepListOf = (rows: ReadonlyArray<ThreadRow>, contextFiles: ReadonlySet<string>): { readonly text: string; readonly threads: number } => {
  const kept = rows.filter((row) => row.conversationIds.some((id) => contextFiles.has(`${idKey(id)}.md`)));
  return { text: [HEADER, ...kept.map((row) => `mailbox\tMailbox\t${row.threadId}`)].join('\n').concat('\n'), threads: kept.length };
};
