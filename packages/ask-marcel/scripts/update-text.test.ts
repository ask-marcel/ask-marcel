import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (file: string): string => readFileSync(path.join(SKILL, file), 'utf8');
const partOf = (text: string, from: string, to: string): string => text.split(from, 2)[1]?.split(to, 1)[0] ?? '';

const [words, run, question] = [textOf('references/update.md'), textOf('INSTRUCTIONS.md'), textOf('references/one-question.md')];

describe('the words on a new version', () => {
  it('a scheduled run says one line and starts no quiet days', () => {
    expect(words).toContain(
      '**A scheduled run (phase 1):** last, run `update --line`. When it gives `line`, add it to the closing message. Ask nothing, and write nothing about it. Phase 2 asks.'
    );
    const phases = partOf(run, '## Two phases', '## Modes');
    expect(phases).toContain('**Phase 1**');
    expect(phases).not.toContain('`update`');
  });

  it('a run asks after the batch of writes, with a fresh look: the check that its start began is done then', () => {
    const close = partOf(run, '### 11. Close', '## Two phases');
    expect(close).toContain('After the batch, run `paths` again. With `update`: `references/update.md`.');
    expect(close.indexOf('references/update.md')).toBeGreaterThan(close.indexOf('`write apply`'));
    expect(words).toContain('one question, the last one of step 11.');
  });

  it('an owner who asks for the new version always gets an answer, also when the program cannot look', () => {
    const asked = partOf(words, '## 4. The owner asks for it', '## 5.');
    expect(asked).toContain('The command fails: say that Ask Marcel could not look, and give <https://github.com/ask-marcel/ask-marcel/releases>.');
    expect(asked).toContain('with `checks` `off`, say that the checks are switched off.');
  });

  it('after a question, the line comes after the answer and asks nothing', () => {
    expect(partOf(question, '## 5. The answer', '## 6.')).toContain('- `paths` gave `update`: `update.md`, section 3.');
    expect(question).toContain('use only `paths` and `tool` (and `update`, section 5).');
    expect(partOf(words, '## 3. After one question', '## 4.')).toContain('Ask nothing.');
  });

  it('nothing is installed by itself, and each answer has its command', () => {
    expect(words).toContain('Never download or install a version by yourself');
    for (const command of ['`update --skip <newest>`', '`update --off`', '`update --on`']) expect(words).toContain(command);
    expect(textOf('SKILL.md')).toContain('With no zip: `references/update.md`.');
  });
});
