import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseWriteOps } from '../src/domain/write-ops.ts';

// The text on writes must not drift from the code of the write batch: its sample is an ops.json that the parser takes,
// the batch takes each command that section 4 names, and it refuses each write that section 6 keeps out of it.
const SKILL = path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel-auto-chef');
const textOf = (name: string): string => readFileSync(path.join(SKILL, name), 'utf8').replaceAll('\r\n', '\n');
const guide = textOf(path.join('references', 'writes.md'));

const sectionOf = (number: number): string => guide.split(/^## /m).find((section) => section.startsWith(`${number}. `)) ?? '';
const commandsOf = (text: string): ReadonlyArray<string> => [
  ...new Set(Array.from(text.matchAll(/(?:create|update|add|mark|remove|delete|move)-[a-z]+-[a-z-]*[a-z]/g), ([name]) => name)),
];
const accepts = (command: string): boolean =>
  ['planner', 'calendar'].some((list) => parseWriteOps(JSON.stringify({ [list]: [{ why: 'A reason', command, options: { start: '2026-12-17T09:00' } }] })).ok) ||
  parseWriteOps(JSON.stringify({ planner: [{ why: 'A reason', command, options: { 'task-id': 'T1' } }] })).ok;

describe('the text on writes', () => {
  it('has a sample of ops.json that the batch takes: one task and one calendar draft', () => {
    const sample = /```json\n([\s\S]*?)\n```/.exec(sectionOf(4))?.[1] ?? 'no sample';

    const writes = parseWriteOps(sample);

    expect(writes.ok ? writes.value.map(({ kind, command }) => [kind, command]) : writes.error.message).toEqual([
      ['task', 'apply-todo-ops'],
      ['calendar', 'create-calendar-draft'],
    ]);
  });

  it('names in section 4 only commands that the batch takes', () => {
    const named = commandsOf(sectionOf(4));

    expect(named).toHaveLength(5);
    expect(named.filter((command) => !accepts(command))).toEqual([]);
  });

  it('keeps for section 6 only writes that the batch refuses', () => {
    const attachments = commandsOf(sectionOf(6)).filter((command) => /attachment|mark/.test(command));
    const notice = { planner: [{ why: 'A reason', command: 'update-planner-task', options: { 'task-id': 'T1', 'notify-others': 'true' } }] };
    const series = { calendar: [{ why: 'A reason', command: 'create-calendar-draft', options: { subject: 'Review', repeat: 'weekly' } }] };

    expect(attachments).toHaveLength(3);
    expect(attachments.filter((command) => accepts(command))).toEqual([]);
    expect([parseWriteOps(JSON.stringify(notice)).ok, parseWriteOps(JSON.stringify(series)).ok]).toEqual([false, false]);
    expect(sectionOf(6)).toContain('--notify-others true');
    expect(sectionOf(6)).toContain('--repeat');
  });

  it('sends every task, calendar draft and move through write plan, one yes and write apply', () => {
    const run = textOf('INSTRUCTIONS.md');

    for (const command of ['write plan', 'write apply', 'write undo']) expect([command, run.includes(command), sectionOf(1).includes(command)]).toEqual([command, true, true]);
    expect(run).not.toContain('command is planned');
    expect(`${sectionOf(1)}${sectionOf(6)}${run}`).not.toMatch(/move-mail-(?:message|thread)|apply-todo-ops --file/);
    expect(textOf(path.join('agents', 'drafter.md'))).toContain('<run>/writes/<group>/ops.json');
  });
});
