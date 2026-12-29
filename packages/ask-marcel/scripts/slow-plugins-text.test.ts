import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parsePlugin } from '../src/domain/plugin.ts';
import { restingLines, restOf } from '../src/domain/plugin-times.ts';

const textOf = (file: string): string => readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'references', file), 'utf8');
const guide = textOf('slow-plugins.md');

const reasonFor = (...front: ReadonlyArray<string>): string => {
  const parsed = parsePlugin('notes.md', ['---', ...front, '---', '## Rules', '- A rule.'].join('\n'));
  return parsed.ok ? '' : parsed.error.message;
};

describe('the page on slow plugins', () => {
  it('is named where an author reads of the line and of a stop at the time limit', () => {
    const rows = textOf('plugins.md')
      .split('\n')
      .filter((line) => line.includes('`slow-plugins.md`'));
    expect(rows).toHaveLength(2);
    expect(rows[0]).toStartWith('| `every_hours`');
    expect(rows[1]).toStartWith('| "stopped after <n> seconds" |');
  });

  it('quotes the reasons of the parser and the line of the plan as they are', () => {
    const hours = reasonFor('kind: script', 'run: x.exe', 'every_hours: 500');
    expect(guide).toContain(`| "${hours.split(', not', 1)[0]}" |`);
    expect(guide).toContain(`| "${reasonFor('kind: rule', 'steps: plan', 'every_hours: 6')}" |`);
    const rest = { name: 'sales-report', dataOf: '2026-12-29T08:10:00.000Z', next: '2026-12-29T14:10:00.000Z', isStopped: false };
    const [line = ''] = restingLines([rest], new Date('2026-12-29T10:00:00.000Z'), 'UTC');
    expect(guide).toContain(`"${line.slice('- '.length)}"`);
  });

  it('says 20 for once a day, because 24 misses a run that starts earlier', () => {
    expect(guide).toContain('For once a day write 20, not 24.');
    const last = { name: 'sales', at: '2026-03-28T07:00:00.000Z', good: null, result: 'done' } as const;
    // 08:00 in Paris on the day when summer time begins: 23 hours after 08:00 of the day before.
    const next = new Date('2026-03-29T06:00:00.000Z');
    expect(restOf(24, last, undefined, next)).toBeDefined();
    expect(restOf(20, last, undefined, next)).toBeUndefined();
  });

  it('gives an example that the parser takes', () => {
    const [, example = ''] = /`(every_hours: \d+)`/.exec(guide) ?? [];
    expect(reasonFor('kind: script', 'run: x.exe', example)).toBe('');
  });

  it('quotes the reason of a wrong word, and its example of a word is right', () => {
    const word = reasonFor('kind: script', 'run: x.exe', 'side_by_side: My CRM');
    expect(guide).toContain(`| "${word.split(', not', 1)[0]}" |`);
    const [, example = ''] = /`(side_by_side: [^`]+)`/.exec(guide) ?? [];
    expect(reasonFor('kind: script', 'run: x.exe', example)).toBe('');
  });
});
