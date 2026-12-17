import { describe, expect, it } from 'bun:test';
import type { CleanUp, MoveChoice } from './clean-up.ts';
import { checkCleanUp, cleanUpOf, cleanUpStatus, isCleanUpForm } from './clean-up.ts';
import { parseFolderRules } from './folder-rules.ts';
import type { InboxList } from './inbox-list.ts';

const RULES = parseFolderRules('| Folder | Role |\n|---|---|\n| Inbox | inbox |\n| Waiting | waiting for others |\n| Archive 2026 | archive |\n| To do | own action |');

const noteOf = (at: number): string => `Mailbox/t${at}.md`;
const notes = (from: number, count: number): ReadonlyArray<string> => Array.from({ length: count }, (_, at) => noteOf(from + at));

const listOf = (count: number, folders: ReadonlyArray<string> = ['Inbox']): InboxList => ({
  at: '2026-12-08T01:58:00.000Z',
  folders,
  threads: notes(0, count).map((note) => ({ note, subject: `S ${note}`, last: '2026-12-07T08:00:00Z' })),
});

const movesTo = (folder: string, threads: ReadonlyArray<string>): ReadonlyArray<MoveChoice> => threads.map((thread) => ({ thread, folder, rule: null, summary: 'It ended.' }));

// C1: 34 Inbox threads, 12 + 8 moves, 14 stay with a reason.
const GOOD: CleanUp = {
  moves: [...movesTo('Waiting', notes(0, 12)), ...movesTo('archive 2026', notes(12, 8))],
  stay: [{ reason: 'not sure: a customer or a supplier thread', threads: notes(20, 14) }],
  otherMoves: [],
};
const NOTHING: CleanUp = { moves: [], stay: [], otherMoves: [] };

const check = (cleanUp: CleanUp, list: InboxList | undefined = listOf(34)): unknown => checkCleanUp(cleanUp, list, RULES);
const refused = (message: string): unknown => ({ ok: false, error: { message: `cleanUp: ${message}` } });

describe('the form of the clean-up: threads, not counts', () => {
  it('a missing list is empty, a missing rule is null, and only the fields that the code reads stay', () => {
    expect(isCleanUpForm({})).toBe(true);
    expect(cleanUpOf({ more: 1 })).toEqual(NOTHING);
    const move = { thread: noteOf(1), folder: 'Waiting', summary: 'They must answer.' };
    const full = { moves: [{ ...move, extra: 'x' }], stay: [{ reason: 'not sure', threads: [noteOf(2)] }], otherMoves: [{ ...move, from: 'To do', rule: 'newsletters' }] };
    expect(isCleanUpForm(full)).toBe(true);
    expect(cleanUpOf(full)).toEqual({ ...full, moves: [{ ...move, rule: null }] });
    expect(isCleanUpForm({ moves: [{ ...move, rule: null }] })).toBe(true);
  });

  it('refuses the old form with counts, and each field of the wrong form', () => {
    const move = { thread: noteOf(1), folder: 'Waiting', summary: 'They must answer.' };
    const wrong: ReadonlyArray<unknown> = [
      null,
      [],
      'counts',
      { inbox: 0 },
      { inbox: 3, moves: [move] },
      { moves: [{ folder: 'Waiting', count: 2 }] },
      { stay: [{ count: 1, reason: 'not sure' }] },
      { otherMoves: [{ from: 'To do', folder: 'Archive 2026', count: 3 }] },
    ];
    for (const value of wrong) expect([value, isCleanUpForm(value)]).toEqual([value, false]);
  });
});

describe('the clean-up check of plan', () => {
  it('C1: each Inbox thread in one group passes', () => {
    expect(check(GOOD)).toEqual({ ok: true, value: { kind: 'ok', atCollect: 34 } });
  });

  it('C2: no counts give missing, with or without an Inbox list', () => {
    expect(checkCleanUp(null, listOf(3), RULES)).toEqual({ ok: true, value: { kind: 'missing' } });
    expect(checkCleanUp(null, undefined, [])).toEqual({ ok: true, value: { kind: 'missing' } });
  });

  it('C4 and C5: an Inbox thread in no group refuses, and the answer names each one', () => {
    expect(check({ ...GOOD, stay: [{ reason: 'not sure', threads: notes(20, 12) }] })).toEqual(refused('2 Inbox threads are in no group: Mailbox/t32.md, Mailbox/t33.md'));
    expect(check(NOTHING, listOf(1))).toEqual(refused('1 Inbox threads are in no group: Mailbox/t0.md'));
  });

  it('C8: an empty Inbox with no move and no stay passes', () => {
    expect(check(NOTHING, listOf(0))).toEqual({ ok: true, value: { kind: 'ok', atCollect: 0 } });
  });

  it('C9: no Inbox list, or a list with no Inbox folder, gives not checked', () => {
    expect(checkCleanUp(GOOD, undefined, RULES)).toEqual({ ok: true, value: { kind: 'not-checked', why: 'no Inbox list of changes' } });
    expect(checkCleanUp(GOOD, listOf(0, []), RULES)).toEqual({ ok: true, value: { kind: 'not-checked', why: 'no Inbox folder in folder-rules.md' } });
  });

  it('the word that plan prints', () => {
    expect(cleanUpStatus({ kind: 'ok', atCollect: 3 })).toBe('ok');
    expect(cleanUpStatus({ kind: 'missing' })).toBe('missing');
    expect(cleanUpStatus({ kind: 'not-checked', why: 'no Inbox list of changes' })).toBe('not checked: no Inbox list of changes');
  });
});
