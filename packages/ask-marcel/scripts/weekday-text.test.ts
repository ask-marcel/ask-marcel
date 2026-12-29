import { expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const ROUTES = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'references', 'question-routes.md');

// In a trial, a small model wrote a wrong weekday in 2 of 2 answers on the calendar.
it('an answer takes today and its weekday from the program, and names no weekday that the agent calculated', () => {
  const section = readFileSync(ROUTES, 'utf8').split('\n## 6. ', 2)[1] ?? '';

  expect(section).toContain('and its weekday come from `ownerNow` of `paths`, never from this computer or your own calculation.');
  expect(section).toContain('run `paths --tz <zone>` with the zone from above');
  expect(section).toContain('**The weekday of another day** comes from `weekdays` of the same answer');
  expect(section).toContain('A day that is not in the list gets no weekday');
});
