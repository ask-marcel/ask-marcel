import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (file: string): string => readFileSync(path.join(SKILL, file), 'utf8');
const partOf = (text: string, from: string, to: string): string => text.split(from, 2)[1]?.split(to, 1)[0] ?? '';

const [words, run, question] = [textOf('references/update.md'), textOf('INSTRUCTIONS.md'), textOf('references/one-question.md')];

describe('the words on a new version', () => {
  it('a scheduled run says nothing and starts no quiet days', () => {
    expect(words).toContain('**A scheduled run (phase 1):** say nothing, write nothing about it, and do not run `update`. Phase 2 asks.');
    const phases = partOf(run, '## Two phases', '## Modes');
    expect(phases).toContain('**Phase 1**');
    expect(phases).not.toContain('`update`');
  });

  it('a run asks at its end, with a fresh look: the check that its start began is done then', () => {
    expect(partOf(run, '### 11. Close', '## Two phases')).toContain('Then run `paths` again. With `update`: `references/update.md`.');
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
