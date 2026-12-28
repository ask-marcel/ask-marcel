import type { FileChange } from './changes.ts';

// The mail comes from the message index, so the notes of `Mailbox/` are not read as files. The
// archive, the indexes, the board of a plan, the inline pictures, the report and the dot files are not news: a prune
// writes an index or a board again, and the note of the item is the news. `Picked/` holds the items
// that `ask-marcel-office-sync get` wrote for the research of a run: research output, not a source.
const SKIPPED_TOP: ReadonlySet<string> = new Set(['Mailbox', 'Picked']);
const SKIPPED_FOLDERS: ReadonlySet<string> = new Set(['_archive', '_meta', '_inline']);
const SKIPPED_NAMES: ReadonlySet<string> = new Set(['_sync-report.md', '_index.md', '_board.md']);

// A file that the sync tool writes for itself, or an old copy: no note of a person.
export const isTechnicalFile = (path: string): boolean => path.split('/').some((part) => SKIPPED_FOLDERS.has(part)) || SKIPPED_NAMES.has(path.slice(path.lastIndexOf('/') + 1));

const isNote = (path: string): boolean =>
  path.endsWith('.md') && !SKIPPED_TOP.has(path.split('/', 1)[0] ?? '') && path.split('/').every((part) => !part.startsWith('.')) && !isTechnicalFile(path);

// A note of the store that changed after the cursor is news. ask-marcel-office-sync writes a note again when its item changes.
export const fileChanges = (files: ReadonlyArray<{ readonly path: string; readonly modifiedAt: string }>, cursor: number): ReadonlyArray<FileChange> =>
  files.flatMap(({ path, modifiedAt }) => (isNote(path) && Date.parse(modifiedAt) > cursor ? { source: 'file', group: 'news', kind: 'changed', path, at: modifiedAt } : []));
