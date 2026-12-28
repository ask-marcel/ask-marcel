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

  it('takes the zone in the order of the plan: the profile, then Microsoft 365, then the computer', () => {
    const line = routes.split('\n').find((one) => one.startsWith('- **The zone**')) ?? '';
    const places = ['of `profile.md`', '`tenantTimeZone`', 'the zone of this computer'].map((word) => line.indexOf(word));

    expect(places.every((at) => at > 0)).toBe(true);
    expect(places).toEqual(places.toSorted((one, other) => one - other));
  });

  it('keeps an entry of some days on each of its days', () => {
    expect(routes).toContain('Keep it when the day that the owner asks for is on or after its start, and before its end.');
  });

  it('the start of a question sends the agent to that section, and a run takes the day from check', () => {
    expect(textOf('references', 'one-question.md')).toContain('`tenantTimeZone` (`question-routes.md`, section 6)');
    expect(routes).toContain('\n## 6. The day and the hours of the owner\n');
    expect(textOf('INSTRUCTIONS.md')).toContain('`ownerNow` is the owner\'s day and hour: take "today" from it, not this computer.');
  });
});
