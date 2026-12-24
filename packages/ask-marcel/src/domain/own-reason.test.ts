import { describe, expect, it } from 'bun:test';
import type { FailedSource } from './failed-source.ts';
import { failedLines } from './failed-source.ts';

const [OWN, OTHER] = [
  'Microsoft refused the access. Perhaps it is switched off for your account. Ask Marcel tries again by itself.',
  'Microsoft refused the access. Ask its owner to give you access.',
];
const failed = (kind: string, source: string, more: Partial<FailedSource> = {}): FailedSource => {
  const since = '2026-12-01T08:00:00.000Z';
  return { kind, source, reason: 'accessDenied (HTTP 403)', since, exact: true, readTo: since, ...more };
};
const linesOf = (sources: ReadonlyArray<FailedSource>, isAll = false): ReadonlyArray<string> => failedLines({ sources, ...(isAll && { isAll }) }, 'UTC');

describe('the reason of a source that Microsoft refuses', () => {
  it.each(['mailbox', 'calendar', 'todo', 'chats'])('the owner is not sent to another person for the own source %s', (kind) => {
    expect(linesOf([failed(kind, 'Mine')])).toEqual([`- **Not updated: Mine**, since 2026-12-01 08:00. Reason: ${OWN}`]);
  });

  it('a team, a site and a single chat have an owner to ask', () => {
    const lines = linesOf([failed('team', 'Sales'), failed('site', 'Offers'), failed('chats', 'Chats', { part: 'Offsite' })]);

    expect(lines.map((line) => line.split('Reason: ', 2)[1])).toEqual([OTHER, OTHER, OTHER]);
  });

  it('another reason of an own source keeps its words, and one reason for all is still one line', () => {
    const busy = linesOf([failed('mailbox', 'Mailbox', { reason: 'HTTP 429' })]);
    const all = linesOf([failed('mailbox', 'Mailbox'), failed('team', 'Sales')], true);

    expect(busy[0]).toEndWith('Reason: Microsoft is busy. Ask Marcel tries again by itself.');
    expect(all).toHaveLength(1);
  });
});
