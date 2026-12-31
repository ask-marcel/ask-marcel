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
    expect(when).toContain('First tell the owner that nothing is new. Then run `paths` again, and with `update` ask this question.');
  });

  it('a run with nothing to write looks too, also a refresh', () => {
    expect(partOf(run, '### 11. Close', '## Two phases')).toContain('With `update`: `references/update.md`. Also with nothing to write.');
    expect(when).toContain('With nothing to write, there is no batch. Run `paths` again at the same place, and with `update` ask this question.');
    expect(textOf('references/checks.md')).toContain('The `paths` at the end of item 7 comes always.');
  });

  it('a scheduled run ends with the line, also when nothing is new, and never tells of a failure', () => {
    const phase = partOf(run, '**Phase 1**', '**Phase 2**');
    expect(phase.trimEnd()).toEndWith('Last: `references/update.md`, section 1.');
    expect(when).toContain('Do this also when the run stops at step 3');
    expect(when).toContain('With `null`, or when the command fails or is not known, say nothing about it');
    expect(parseOptions(['update', '--line'], 'C:/work').ok).toBe(true);
  });

  it('the rules of the question stay: one time, last, and not with the offer of a plugin', () => {
    for (const rule of ['One time in a conversation.', 'one question, the last one of step 11.', 'Not in a conversation with a plugin offer', 'Never before it.'])
      expect(when).toContain(rule);
  });
});
