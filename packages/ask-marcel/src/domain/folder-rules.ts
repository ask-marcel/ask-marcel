// The folder table of `memory/folder-rules.md`: each real mail folder of the owner and its role. The owner writes the
// file with the run, so the reader is lenient: it finds the first table with a Folder and a Role column, and it
// removes the Markdown marks (` and *) of a cell. The other tables of the file (the move rules) have other columns.

export type FolderRule = { readonly folder: string; readonly role: string };

const INBOX_ROLE = 'inbox';

const cellsOf = (line: string): ReadonlyArray<string> =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.replaceAll(/[`*]/g, '').trim());

const isTableLine = (line: string): boolean => line.includes('|');
const isRule = (line: string): boolean => /^[\s|:-]+$/.test(line);
// `known` is a cell of the table (trimmed already); `given` comes from the agent or the store.
const sameName = (known: string, given: string): boolean => known.toLowerCase() === given.trim().toLowerCase();

export const parseFolderRules = (text: string): ReadonlyArray<FolderRule> => {
  const lines = text.split(/\r?\n/);
  // A line with no bar is one cell, so it can never hold the two column names.
  const start = lines.findIndex((line) => {
    const names = new Set(cellsOf(line).map((cell) => cell.toLowerCase()));
    return names.has('folder') && names.has('role');
  });
  if (start === -1) return [];
  const names = cellsOf(lines[start] ?? '').map((cell) => cell.toLowerCase());
  const [folderAt, roleAt] = [names.indexOf('folder'), names.indexOf('role')];
  const body = lines.slice(start + 1);
  const end = body.findIndex((line) => !isTableLine(line));
  return (end === -1 ? body : body.slice(0, end))
    .filter((line) => !isRule(line))
    .map((line) => cellsOf(line))
    .map((cells) => ({ folder: cells[folderAt] ?? '', role: (cells[roleAt] ?? '').toLowerCase() }))
    .filter((rule) => rule.folder !== '');
};

export const inboxFoldersOf = (rules: ReadonlyArray<FolderRule>): ReadonlyArray<string> => rules.filter((rule) => rule.role === INBOX_ROLE).map((rule) => rule.folder);

// The roles that make a folder no target: the Inbox, and a folder with no role (`writes.md`, section 8).
const NOT_TARGET_ROLES: ReadonlySet<string> = new Set([INBOX_ROLE, 'no role', '']);

// A folder that a clean-up can move mail to: a folder of the table, with a role that is not inbox and not "no role".
export const isMoveTarget = (rules: ReadonlyArray<FolderRule>, folder: string): boolean => rules.some((rule) => sameName(rule.folder, folder) && !NOT_TARGET_ROLES.has(rule.role));

export const isInboxFolder = (folders: ReadonlyArray<string>, folder: string): boolean => folders.some((one) => sameName(one, folder));
