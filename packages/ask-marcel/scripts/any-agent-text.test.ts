import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// Ask Marcel works in an AI agent that can start programs on the computer of the user. It was tried with Claude, Hermes and Kimi Code, so no
// text may say more than that of another agent.
const ROOT = path.join(import.meta.dir, '..', '..', '..');
const textOf = (...parts: ReadonlyArray<string>): string => readFileSync(path.join(ROOT, ...parts), 'utf8');
const [readme, guide] = [textOf('README.md'), textOf('docs', 'guide.md')];
const install = textOf('skills', 'ask-marcel', 'INSTALL.md');
const harnesses = textOf('skills', 'ask-marcel', 'references', 'harnesses.md');

describe('the AI agents that the texts name', () => {
  it('are each one that can start programs, and the reader hears what was tried', () => {
    expect(readme).toContain('for AI agents that can start programs on your computer, like Claude, Hermes or Kimi Code.');
    expect(readme).toContain('Tried with Claude, Hermes and Kimi Code.');
    expect(readme).toContain('Cowork, web chats and cloud agents do not work.');
    expect(guide).toContain('Tried with Claude, Hermes and Kimi Code.');
    expect(guide).toContain(
      'in a first short use: Hermes on Linux, Kimi Code on Windows. Both worked with no problem. A daily plan by itself (a scheduled run) was not tried there. |'
    );
    expect(guide).toContain('It blocks the internet for programs until you allow it.');
  });

  it('have their skills folder in the install, and an old version is looked for in each of them', () => {
    expect(install).toContain('Gemini CLI, Kimi Code: `~/.agents/skills/`');
    expect(install).toContain(String.raw`- Hermes: ${'`'}~/.hermes/skills/${'`'} (Windows: ${'`'}%LOCALAPPDATA%\hermes\skills`);
    expect(install).toContain('each other skills folder, also `~/.copilot/skills/`, `~/.gemini/skills/` and `~/.kimi-code/skills/`');
  });

  it('keep their questions on, and the reader names the skills folder that version 1.0.0 does not know', () => {
    expect(guide).toContain('answer `~/.hermes/skills/` (on Windows');
    expect(guide).toContain('For Kimi Code, answer `~/.agents/skills/`.');
    expect(guide).toContain('Use no mode in which your agent decides without you');
    expect(harnesses).toContain('Use no mode in which the agent decides without him, such as "Never Ask"');
  });

  it('send what a task needs to the company behind their model, and each page says so', () => {
    for (const page of [readme, guide, textOf('docs', 'your-data.md')]) expect(page).toContain('to the company behind its AI model');
  });

  it('are called tried on the page of the harnesses only for what somebody did there', () => {
    const tried = harnesses.split('## 3. What was tried', 2)[1]?.split('\n## ', 1)[0] ?? '';

    for (const row of ['| Hermes Agent | Linux |', '| Kimi Code | Windows |'])
      expect(tried).toContain(`${row} 29 December 2026: a first short use by one person | Worked, with no problem |`);
    expect(tried).toContain('| Hermes Agent, Kimi Code | All | A scheduled run | Not tried yet |');
    expect(tried).toContain('| Codex | All | Everything | Not tried yet |');
    expect(tried).toContain('A scheduled run: the start of the program, a console window, the app closed, a run after sleep | Not tried yet |');
  });
});
