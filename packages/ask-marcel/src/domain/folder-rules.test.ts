import { describe, expect, it } from 'bun:test';
import { inboxFoldersOf, isMoveTarget, parseFolderRules } from './folder-rules.ts';

const RULES = [
  '# Folder rules',
  '',
  '| Folder | Role | What goes there | Example |',
  '|:---|:---|:---|:---|',
  '| Inbox | inbox | New mail | |',
  '| `To do` | **Own action** | Threads to act on | a request |',
  '| Waiting | waiting for others | Answers to come | |',
  '|  | archive | a row with no folder | |',
  '| Archive 2026 | archive | Closed threads | |',
  '',
  '## Never',
  '',
  '- Deleted Items',
  '',
  '## Move rules',
  '',
  '| Type | Target folder | Yes on |',
  '|:---|:---|:---|',
  '| Newsletter | Archive 2026 | 2026-12-01 |',
].join('\n');

describe('the folder table of folder-rules.md', () => {
  it('reads each row of the first table with a Folder and a Role column, with no Markdown marks', () => {
    expect(parseFolderRules(RULES)).toEqual([
      { folder: 'Inbox', role: 'inbox' },
      { folder: 'To do', role: 'own action' },
      { folder: 'Waiting', role: 'waiting for others' },
      { folder: 'Archive 2026', role: 'archive' },
    ]);
  });

  it('finds the columns by their names, in any place, and stops at the end of the table', () => {
    const text = 'Intro\n| Role | Folder |\n|---|---|\n| inbox | Boîte de réception |\n| reference | Keep |\ntext after\n| inbox | Not a row |';

    expect(parseFolderRules(text)).toEqual([
      { folder: 'Boîte de réception', role: 'inbox' },
      { folder: 'Keep', role: 'reference' },
    ]);
  });

  it('gives no row for a text with no such table, or a table with one of the two columns only', () => {
    expect(parseFolderRules('')).toEqual([]);
    expect(parseFolderRules('| Type | Target folder |\n|---|---|\n| Newsletter | Archive |')).toEqual([]);
    expect(parseFolderRules('| Folder | Use |\n|---|---|\n| Inbox | inbox |')).toEqual([]);
  });

  it('reads a table with Windows line ends and a row with no outer bars', () => {
    expect(parseFolderRules('| Folder | Role |\r\n|---|---|\r\nInbox | inbox\r\n')).toEqual([{ folder: 'Inbox', role: 'inbox' }]);
  });

  it('reads an indented row, a row with no spaces, and the last row of a text with no line end', () => {
    expect(parseFolderRules('| Folder | Role |\n|---|---|\n  | Inbox | inbox |\n|Waiting|waiting for others|\n| Keep | reference |')).toEqual([
      { folder: 'Inbox', role: 'inbox' },
      { folder: 'Waiting', role: 'waiting for others' },
      { folder: 'Keep', role: 'reference' },
    ]);
  });

  it('a short row gives an empty cell: no folder is no row, and no role is an empty role', () => {
    expect(parseFolderRules('| Role | Folder |\n|---|---|\n| inbox |\n| archive | Old |')).toEqual([{ folder: 'Old', role: 'archive' }]);
    expect(parseFolderRules('| Folder | Role |\n|---|---|\n| Keep |\n')).toEqual([{ folder: 'Keep', role: '' }]);
  });

  it('the Inbox folders are the rows with the role inbox, in any case', () => {
    const rules = parseFolderRules('| Folder | Role |\n|---|---|\n| Inbox | Inbox |\n| Shared in | inbox |\n| Waiting | waiting for others |');

    expect(inboxFoldersOf(rules)).toEqual(['Inbox', 'Shared in']);
  });

  it('a move target is a folder of the table, in any case, with a role that is not inbox', () => {
    const rules = parseFolderRules(RULES);

    expect(isMoveTarget(rules, 'Waiting')).toBe(true);
    expect(isMoveTarget(rules, ' archive 2026 ')).toBe(true);
    expect(isMoveTarget(rules, 'Inbox')).toBe(false);
    expect(isMoveTarget(rules, 'Archiv')).toBe(false);
    expect(isMoveTarget(rules, 'Deleted Items')).toBe(false);
  });

  it('a folder with the role "no role", or an empty role, is never a move target', () => {
    const rules = parseFolderRules('| Folder | Role |\n|---|---|\n| To_Do | own action |\n| Old stuff | No Role |\n| Misc |  |\n| Shared | **no role** |');

    expect(isMoveTarget(rules, 'To_Do')).toBe(true);
    expect(isMoveTarget(rules, 'Old stuff')).toBe(false);
    expect(isMoveTarget(rules, 'Misc')).toBe(false);
    expect(isMoveTarget(rules, 'Shared')).toBe(false);
  });
});
