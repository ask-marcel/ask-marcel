import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// The install must work in an agent that nobody of us knows: a rule comes first, and the names are only examples.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const [install, harnesses] = ['INSTALL.md', 'references/harnesses.md'].map((file) => readFileSync(path.join(SKILL, file), 'utf8')) as [string, string];

describe('the install in any AI agent', () => {
  it('asks the agent for its own skills folder before it names one', () => {
    const rule = install.indexOf('1. Your user skills folder is the one that your own documentation or settings name.');

    expect(rule).toBeGreaterThan(0);
    expect(rule).toBeLessThan(install.indexOf('Claude Code: `~/.claude/skills/`'));
    expect(install).toContain('`~/.agents/skills/` (others: only if they read it)');
    expect(install).toContain('Check there that you find the skill.');
  });

  it('stops where an agent cannot do its part, with words for the user', () => {
    expect(install).toContain('Without programs, files and internet on this computer, stop: `references/harnesses.md`, section 5.');
    const page = harnesses.split('\n## 5. An install in any agent\n', 2)[1] ?? '';

    for (const said of ['install nothing. Say which one', 'The owner changes a setting, not you.', 'add `bin/` to `.gitignore` after a yes', 'leave no second copy'])
      expect(page).toContain(said);
  });

  it('unzips on Windows with no folder after -C, which the tar of Windows refuses for some letters', () => {
    expect(install).toContain("`cd '<new>'; tar -xf '<zip>'` (PowerShell)");
    // The way in which smoke-unzip.ts finds the command.
    expect(/^4\. .*?`([^`]+)` \(PowerShell\)/m.exec(install)?.[1]).toBe("cd '<new>'; tar -xf '<zip>'");
    expect(install).not.toMatch(/tar [^`]*-C/);
  });
});
