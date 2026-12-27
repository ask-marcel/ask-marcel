import { describe, expect, it } from 'bun:test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// A rule that leaves INSTRUCTIONS.md or memory.md for a page of its own is lost when no text sends the agent to that page.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...file: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...file), 'utf8').replaceAll('\r\n', '\n');
const lineOf = (text: string, start: string): string => text.split('\n').find((line) => line.trimStart().startsWith(start)) ?? '';
const main = textOf('INSTRUCTIONS.md');

describe('the pages that the instructions send the agent to', () => {
  it('are all in the skill', () => {
    const named = new Set(Array.from(main.matchAll(/`((?:references|agents)\/[a-z-]+\.md)`/g), ([, file = '']) => file));

    expect(named.size).toBeGreaterThan(20);
    expect([...named].filter((file) => !existsSync(path.join(SKILL, file)))).toEqual([]);
  });

  it('are each named by the instructions or by another page', () => {
    const pages = readdirSync(path.join(SKILL, 'references'));
    const others = (page: string): string =>
      pages
        .filter((other) => other !== page)
        .map((other) => textOf('references', other))
        .join('\n') +
      main +
      textOf('SKILL.md');

    expect(pages.filter((page) => !others(page).includes(`${page}\``))).toEqual([]);
  });
});

describe('the lists of the start check that are seldom there', () => {
  it('have each a line of their own in the page', () => {
    const [names = ''] = lineOf(main, '- `moved`,').split(': when', 1);
    const lists = Array.from(names.matchAll(/`([a-zA-Z]+)`/g), ([, name = '']) => name);
    const page = textOf('references', 'start-check.md');

    expect(lists).toEqual(['moved', 'oldWorkspace', 'invalidPlugins', 'missingResearchTools', 'overLimit', 'staleFollowUps']);
    expect(lists.filter((name) => lineOf(page, `- \`${name}\`: `) === '')).toEqual([]);
    expect(lineOf(main, '- `moved`,')).toContain('do its line of `references/start-check.md`');
  });

  it('ask nothing in phase 1', () => {
    const page = textOf('references', 'start-check.md');

    expect(lineOf(page, '- `moved`:')).toContain('In phase 1, only write it in `questions.md`.');
    expect(lineOf(page, '- `staleFollowUps`:')).toContain('In phase 1, write the rows in `questions.md`.');
  });
});

describe('the folder roles', () => {
  const page = textOf('references', 'folder-roles.md');

  it('are read before the roles are asked and before the mail is sorted', () => {
    expect(lineOf(main, '- `missingMemory`:')).toContain('Do section 2 of `references/folder-roles.md`. For the other files, do section 4 of `references/memory.md`.');
    expect(textOf('references', 'memory.md').split('\n## 4. First start\n', 2)[1]).toContain('Never ask the owner a fact that the tool gave');
    expect(lineOf(main, 'In each run with a plan, the main run sorts')).toContain('by the folder roles (`references/folder-roles.md`');
    expect(page).toContain('\n## 2. The questions at the first start\n');
    expect(page).toContain('For each folder, ask the owner what the folder is for');
  });

  it('keep each role, and the file that is the truth for the waiting items', () => {
    const roles = Array.from(page.matchAll(/^\| ([a-z ]+) \| /gm), ([, role = '']) => role);

    expect(roles).toEqual(['inbox', 'own action', 'waiting for others', 'to read', 'client problem', 'reference', 'archive', 'no role']);
    expect(page).toContain('**`follow-ups.md` is the truth for the waiting items.**');
    expect(lineOf(page, '| no role |')).toContain('The run never proposes a move into it.');
    expect(page).toContain('A thread with a closed row goes to the archive role.');
    expect(page).toContain('**An old `folder-rules.md` with no Role column:** ask the role of each folder one time');
  });
});

describe('a helper agent that stops early', () => {
  it('has its rule on the page of the harnesses', () => {
    expect(lineOf(main, '- **A helper agent stops early**')).toContain('`references/harnesses.md`, section 4.');
    expect(textOf('references', 'harnesses.md').split('\n## 4. A helper agent stops early\n', 2)[1]).toContain('Do not start the same brief again on the same drafts.');
  });
});
