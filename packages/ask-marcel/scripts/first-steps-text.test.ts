import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// The owner wants one question at the end of a new install: only questions, or also the daily plan.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...parts: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...parts), 'utf8').replaceAll('\r\n', '\n');
const page = textOf('references', 'first-steps.md');
const lineOf = (text: string, start: string): string => text.split('\n').find((line) => line.startsWith(start)) ?? '';

describe('the end of an install', () => {
  it('asks how the owner wants to use Ask Marcel, with both answers', () => {
    expect(page).toContain('\n**How do you want to use Ask Marcel?**\n');
    expect(page).toContain(
      '1. **Only questions (Recommended to start):** ask about your mail, files, calendar or Teams at any time. Nothing runs by itself, and no plan is made.\n'
    );
    expect(page).toContain(
      '2. **Questions and the daily plan:** Marcel also makes your plan and unsent mail drafts when you say "run Ask Marcel". The first run takes longer, because it copies your last days and asks a few set-up questions.\n'
    );
  });

  it('asks it only after a new install, never after an update', () => {
    const install = textOf('INSTALL.md');
    const updated = lineOf(install, '- **You replaced or removed an old version:**');

    expect(updated).toContain('say "run Ask Marcel" in a new session.');
    expect(updated).toContain('Never open `first-steps.md`.');
    expect(install.indexOf(updated)).toBeLessThan(install.indexOf('- **Only after a new install:** `references/first-steps.md`'));
    expect(textOf('references', 'update.md')).toContain('this was an update: say "run Ask Marcel" in a new session, and never open `first-steps.md`.');
    expect(page).toContain('Then do not ask the question of section 1:');
    expect(lineOf(page, '- **It was an update.**')).toContain(
      'in any folder, also under its old name `ask-marcel-auto-chef`. It counts also when you removed or replaced it a moment ago.'
    );
    expect(lineOf(textOf('references', 'update.md'), '- **An agent puts a new version in its place**')).toContain('also no `ask-marcel-auto-chef/`, the install is new');
  });

  it('asks nobody who has chosen already: he came with a question or an order for a run', () => {
    const chosen = lineOf(page, '- **The owner has chosen already.**');

    expect(chosen).toContain('a question, a mail to answer or an order for a run, for example "first Ask Marcel run". The install was only a step on the way.');
    expect(chosen).toContain('Go on with his request here, or give him the same words for the new session.');
  });

  it('says what to write next for each answer, and closes no way', () => {
    expect(lineOf(page, '| 1 |')).toContain('What is on my calendar today?');
    expect(lineOf(page, '| 1 |')).toContain('If you want the plan one day, write: first Ask Marcel run.');
    expect(lineOf(page, '| 2 |')).toContain('Write there: first Ask Marcel run.');
    expect(page).toContain('Do not say that answer 1 excludes mail drafts');
    expect(page).toContain('The answer is saved nowhere, and it closes nothing.');
  });

  it('offers the background update and the morning plan only in a run, so an owner with only questions never hears of it', () => {
    expect(page).toContain('With answer 1, do not speak of the background update or of a plan each morning.');
    expect(textOf('references', 'one-question.md')).not.toMatch(/background update|morning plan|background\.md/);
    expect(textOf('INSTRUCTIONS.md')).toContain('Then, in each run: `references/background.md`, section 1.');
  });
});
