import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseOptions } from '../src/composition/options.ts';

const textOf = (file: string): string => readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', file), 'utf8');
const partOf = (text: string, from: string, to: string): string => text.split(from, 2)[1]?.split(to, 1)[0] ?? '';
const [run, words] = [textOf('INSTRUCTIONS.md'), textOf('references/update.md')];
const when = partOf(words, '## 1. When to say it', '## 2.');

describe('a newer version in each kind of run', () => {
  it('a run that finds nothing new looks too, after the line that nothing is new', () => {
    const gate = partOf(run, '3. Stop only when `nothingNew` is true', '\n');
    expect(gate).toContain('do `references/update.md`, section 1, and stop.');
    expect(gate.indexOf('update.md')).toBeGreaterThan(gate.indexOf('"nothing new since <time>"'));
    expect(when).toContain('First tell the owner that nothing is new. Then do section 2.');
  });

  it('a run with nothing to write looks too, also a refresh', () => {
    expect(partOf(run, '### 11. Close', '## Two phases')).toContain('With `update`: `references/update.md`. Without it, or with nothing to write, too.');
    expect(when).toContain('At this place, always do section 2, also when `paths` gave no `update`');
    expect(partOf(words, '## 2. In a run', '## 3.')).toContain('Run `update --ask`.');
    expect(textOf('references/checks.md')).toContain('The `paths` at the end of item 7 comes always.');
  });

  it('a scheduled run ends with the line, also when nothing is new, and never tells of a failure', () => {
    const phase = partOf(run, '**Phase 1**', '**Phase 2**');
    expect(phase.trimEnd()).toEndWith('Last: `references/update.md`, section 1.');
    expect(when).toContain('Do this also when the run stops at step 3');
    expect(when).toContain('With `null`, or when the command fails or is not known, say nothing about it');
    expect(parseOptions(['update', '--line'], 'C:/work').ok).toBe(true);
  });

  it('an owner who asks gets a look of now, and never hears "the newest" without an answer', () => {
    const asked = partOf(words, '## 4. The owner asks for it', '## 5.');
    expect(asked).toContain('run `update --now`');
    expect(asked).toContain('Both are false: say that Ask Marcel could not look now, and give `page`. Never say that the owner has the newest version.');
    for (const flag of ['--ask', '--now']) expect(parseOptions(['update', flag], 'C:/work').ok).toBe(true);
  });

  it('only an answer starts the quiet days of the question', () => {
    expect(when).toContain('`update --ask` starts none: only an answer does.');
    expect(partOf(words, '## 2. In a run', '## 3.')).toContain('| Later | `update --later <newest>`.');
    expect(partOf(words, '| Yes |', '\n')).toContain('Then `update --later <newest>`');
    expect(parseOptions(['update', '--later', '1.4.0'], 'C:/work').ok).toBe(true);
  });

  it('the rules of the question stay: one time, last, and not with the offer of a plugin', () => {
    for (const rule of ['One time in a conversation.', 'one question, the last one of step 11.', 'Not in a conversation with a plugin offer', 'Never before it.'])
      expect(when).toContain(rule);
  });
});
