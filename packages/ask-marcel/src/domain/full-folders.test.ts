import { describe, expect, it } from 'bun:test';
import type { Change, FileChange } from './changes.ts';
import { renderDigest } from './digest.ts';

const AT = '2026-12-21T09:00:00.000Z';
const fileAt = (path: string, more: Partial<FileChange> = {}): FileChange => ({ source: 'file', group: 'news', kind: 'changed', at: AT, path, ...more });
const many = (count: number, folder: string, more: Partial<FileChange> = {}): ReadonlyArray<FileChange> =>
  Array.from({ length: count }, (_, at) => fileAt(`${folder}/page-${at}.md`, more));
const linesOf = (...changes: ReadonlyArray<Change>): ReadonlyArray<string> =>
  renderDigest({ since: AT, news: changes.length, owner: 0 }, changes)
    .split('\n')
    .filter((line) => line.startsWith('- '));

describe('a folder with many new files at once', () => {
  it('has one line with its count and some names, after the other changes of the day', () => {
    const site = [...many(119, 'OneDrive/Sam Lee/Documents/Web/Site/pages'), fileAt('OneDrive/Sam Lee/Documents/Web/Site/start.md', { at: '2026-12-21T10:00:00.000Z' })];

    expect(linesOf(...site, fileAt('Chats/Kim/2026-12-21.md'))).toEqual([
      `- ${AT} changed file: Chats/Kim/2026-12-21.md`,
      '- 2026-12-21T10:00:00.000Z 120 changed files in OneDrive/Sam Lee/Documents/Web/Site: page-0.md, page-1.md, page-2.md, page-3.md, page-4.md, and 115 more. Each one has a line in `changes.jsonl`: look there for the open items and the people of the plan',
    ]);
  });

  it('starts at 40 files: 39 keep their lines', () => {
    expect(linesOf(...many(39, 'OneDrive/Sam Lee/Documents/Web'))).toHaveLength(39);
    expect(linesOf(...many(40, 'OneDrive/Sam Lee/Documents/Web'))).toHaveLength(1);
  });

  it('is one of a library, below the folder of the owner, the site or the workspace', () => {
    const joined = ['SharePoint sites/Sales/Documents/Web', 'Loop workspaces/Plans/Pages/Web'];
    const apart = [
      'OneDrive/Sam Lee/Documents',
      'SharePoint sites/Sales/Documents',
      'Loop workspaces/Plans/Pages',
      'Chats/Kim/2026',
      'Teams/Sales/General/2026',
      'Planner/Board/Cards',
    ];

    for (const folder of joined) expect([folder, linesOf(...many(40, folder)).length]).toEqual([folder, 1]);
    for (const folder of apart) expect([folder, linesOf(...many(40, folder)).length]).toEqual([folder, 40]);
  });

  it('joins no two folders, and no two days', () => {
    const [one, two] = [many(20, 'OneDrive/Sam Lee/Documents/Web'), many(20, 'OneDrive/Sam Lee/Documents/Offers')];

    expect(linesOf(...one, ...two)).toHaveLength(40);
    expect(linesOf(...one, ...many(20, 'OneDrive/Sam Lee/Documents/Web', { at: '2026-12-20T09:00:00.000Z' }))).toHaveLength(40);
  });

  it('leaves the line of each file that has a mark of its own', () => {
    const marks: ReadonlyArray<Partial<FileChange>> = [
      { maybeOwn: true },
      { maybeOlder: true },
      { copiedAgain: true },
      { cameLate: true },
      { sourceName: 'Sales' },
      { messages: 'since 09:00' },
    ];

    for (const mark of marks) expect(linesOf(...many(40, 'OneDrive/Sam Lee/Documents/Web'), fileAt('OneDrive/Sam Lee/Documents/Web/marked.md', mark))).toHaveLength(2);
  });

  it('takes no mail and no plugin file', () => {
    const plugin = Array.from({ length: 40 }, (_, at): Change => ({
      source: 'plugin',
      group: 'news',
      kind: 'changed',
      plugin: 'scan',
      path: `OneDrive/Sam Lee/Documents/Web/${at}.md`,
      at: AT,
    }));

    expect(linesOf(...plugin)).toHaveLength(40);
  });
});
