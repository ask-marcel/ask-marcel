import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

// The texts on the day of the owner. They closed a fault of the first trial of test-2.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel');
const textOf = (...file: ReadonlyArray<string>): string => readFileSync(path.join(SKILL, ...file), 'utf8').replaceAll('\r\n', '\n');
const routes = textOf('references', 'question-routes.md');

describe('the day of the owner in the text of the skill', () => {
  it('each command of the question routes with a date word gets the zone', () => {
    const spans = routes.split('`').filter((_, at) => at % 2 === 1);
    const calls = spans.filter((span) => /(?:^| )--[a-z-]+ (?:today|tomorrow)\b/.test(span));

    expect(calls.length).toBeGreaterThan(1);
    expect(calls.filter((call) => !call.endsWith(' --tz <zone>'))).toEqual([]);
    expect(routes).toContain('**Give `--tz <zone>` to each command with a date word.**');
  });

  it('the start of a question sends the agent to that section, and a run takes the day from check', () => {
    expect(textOf('references', 'one-question.md')).toContain('`tenantTimeZone` (`question-routes.md`, section 6)');
    expect(routes).toContain('\n## 6. The day and the hours of the owner\n');
    expect(textOf('INSTRUCTIONS.md')).toContain('`ownerNow` is the owner\'s day and hour: take "today" from it, not this computer.');
  });
});
