import { describe, expect, it } from 'bun:test';
import type { CleanUp, MoveChoice, OtherMove } from './clean-up.ts';
import { checkCleanUp, cleanUpCounts, cleanUpOf, cleanUpStatus, isCleanUpForm } from './clean-up.ts';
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
// GOOD with other fields, against the Inbox list of 34 threads.
const checkWith = (fields: Partial<CleanUp>): unknown => check({ ...GOOD, ...fields });
const othersTo = (folder: string, from: string, threads: ReadonlyArray<string>): ReadonlyArray<OtherMove> => movesTo(folder, threads).map((move) => ({ ...move, from }));
const refused = (message: string): unknown => ({ ok: false, error: { message: `cleanUp: ${message}` } });
const wrongTarget = (folder: string): unknown => refused(`${folder} is not a folder of folder-rules.md with a role other than inbox`);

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
      { moves: {} },
      { moves: [null] },
      { moves: [{ ...move, thread: ' ' }] },
      { moves: [{ ...move, folder: '' }] },
      { moves: [{ ...move, summary: ' ' }] },
      { moves: [{ ...move, rule: 3 }] },
      { moves: [{ ...move, rule: '' }] },
      { stay: [{ reason: 'not sure' }] },
      { stay: [{ reason: 'not sure', threads: [] }] },
      { stay: [{ reason: 'not sure', threads: [noteOf(1), ''] }] },
      { stay: [{ threads: [noteOf(1)] }] },
      { otherMoves: [move] },
    ];
    for (const value of wrong) expect([value, isCleanUpForm(value)]).toEqual([value, false]);
  });
});

describe('the counts of the clean-up come from its threads', () => {
  it('gives the count for each target folder, each reason and each pair of folders, with one entry for two spellings of a folder', () => {
    const otherMoves = [
      ...othersTo('Archive 2026', 'To do', [noteOf(0), noteOf(1)]),
      ...othersTo('archive 2026', 'to do', [noteOf(2)]),
      ...othersTo('Waiting', 'To do', [noteOf(3)]),
    ];
    const moves = [...GOOD.moves, ...movesTo('waiting ', [noteOf(40)])];

    expect(cleanUpCounts({ ...GOOD, moves, otherMoves })).toEqual({
      inbox: 35,
      moves: [
        { folder: 'Waiting', count: 13 },
        { folder: 'archive 2026', count: 8 },
      ],
      stay: [{ reason: 'not sure: a customer or a supplier thread', count: 14 }],
      otherMoves: [
        { from: 'To do', folder: 'Archive 2026', count: 3 },
        { from: 'To do', folder: 'Waiting', count: 1 },
      ],
    });
    expect(cleanUpCounts(NOTHING)).toEqual({ inbox: 0, moves: [], stay: [], otherMoves: [] });
  });
});

describe('the clean-up check of plan', () => {
  it('C1: each Inbox thread in one group passes', () => {
    expect(check(GOOD)).toEqual({ ok: true, value: { kind: 'ok', atCollect: 34 } });
  });

  it('C2: no clean-up gives missing, with or without an Inbox list', () => {
    expect(checkCleanUp(null, listOf(3), RULES)).toEqual({ ok: true, value: { kind: 'missing' } });
    expect(checkCleanUp(null, undefined, [])).toEqual({ ok: true, value: { kind: 'missing' } });
  });

  it('C3: a thread that the Inbox list does not have refuses, as a move or as a thread that stays', () => {
    const old = 'Mailbox/old.md';
    const unknown = refused(`${old} is not an Inbox thread of the collect`);

    expect(checkWith({ moves: [...GOOD.moves, ...movesTo('Waiting', [old])] })).toEqual(unknown);
    expect(checkWith({ stay: [...GOOD.stay, { reason: 'not sure', threads: [old] }] })).toEqual(unknown);
  });

  it('C4 and C5: an Inbox thread in no group refuses, and the answer names each one', () => {
    expect(checkWith({ stay: [{ reason: 'not sure', threads: notes(20, 12) }] })).toEqual(refused('2 Inbox threads are in no group: Mailbox/t32.md, Mailbox/t33.md'));
    expect(check(NOTHING, listOf(1))).toEqual(refused('1 Inbox threads are in no group: Mailbox/t0.md'));
  });

  it('a thread in two groups refuses; a thread of the Inbox can also have a move out of each other folder', () => {
    const threads = [noteOf(3)];
    const twice = refused('Mailbox/t3.md is in two groups');
    const fromToDo = othersTo('Archive 2026', 'To do', threads);

    expect(checkWith({ stay: [...GOOD.stay, { reason: 'not sure', threads }] })).toEqual(twice);
    expect(checkWith({ moves: [...GOOD.moves, ...movesTo('Archive 2026', threads)] })).toEqual(twice);
    expect(checkWith({ otherMoves: [...fromToDo, ...othersTo('Archive 2026', 'Waiting', threads)] })).toMatchObject({ ok: true });
    expect(checkWith({ otherMoves: [...fromToDo, ...othersTo('Waiting', 'to do ', threads)] })).toEqual(twice);
  });

  it('C6: a group that stays with no reason, or with no move rule as its reason, refuses', () => {
    const noReason = refused('each group that stays needs a reason. No move rule is not a reason');
    const first = { reason: 'not sure', threads: notes(20, 4) };
    for (const reason of ['', '  ', 'No move rules yet', 'no rule for it', 'there are no rules']) {
      const answer = checkWith({ stay: [first, { reason, threads: notes(24, 10) }] });
      expect([reason, answer]).toEqual([reason, noReason]);
    }
    expect(checkWith({ stay: [{ reason: 'the rules of the customer are not clear', threads: notes(20, 14) }] })).toMatchObject({ ok: true });
  });

  it('C7 and C20: a target that is not in folder-rules.md, or the Inbox, refuses, also for the other folders', () => {
    const toWrong = movesTo('Archiv', notes(12, 8));
    const toInbox = movesTo('Inbox', notes(0, 20));
    const fromToDo = othersTo('Old', 'To do', [noteOf(50)]);

    expect(checkWith({ moves: [...GOOD.moves.slice(0, 12), ...toWrong] })).toEqual(wrongTarget('Archiv'));
    expect(checkWith({ moves: toInbox })).toEqual(wrongTarget('Inbox'));
    expect(checkWith({ otherMoves: fromToDo })).toEqual(wrongTarget('Old'));
  });

  it('a move out of a folder with the role inbox is not for otherMoves, with or without an Inbox list', () => {
    const otherMoves = othersTo('Waiting', ' inbox', [noteOf(20)]);
    const wrong = refused('the move of Mailbox/t20.md is out of the Inbox: put it in moves, or let the thread stay');

    expect(checkWith({ otherMoves })).toEqual(wrong);
    const noList: unknown = checkCleanUp({ ...NOTHING, otherMoves }, undefined, RULES);
    expect(noList).toEqual(wrong);
  });

  it('C8: an empty Inbox with no move and no stay passes', () => {
    expect(check(NOTHING, listOf(0))).toEqual({ ok: true, value: { kind: 'ok', atCollect: 0 } });
  });

  it('C9: no Inbox list, or a list with no Inbox folder, gives not checked; a wrong target, reason or double thread still refuses', () => {
    const lists: ReadonlyArray<readonly [InboxList | undefined, string]> = [
      [undefined, 'no Inbox list of changes'],
      [listOf(0, []), 'no Inbox folder in folder-rules.md'],
    ];
    const wrong: ReadonlyArray<CleanUp> = [
      { ...NOTHING, moves: movesTo('Old', [noteOf(1)]) },
      { ...NOTHING, moves: movesTo('Waiting', [noteOf(1), noteOf(1)]) },
      { ...NOTHING, stay: [{ reason: '', threads: [noteOf(1)] }] },
    ];
    for (const [list, why] of lists) {
      expect(checkCleanUp(GOOD, list, RULES)).toEqual({ ok: true, value: { kind: 'not-checked', why } });
      for (const cleanUp of wrong) expect(checkCleanUp(cleanUp, list, RULES)).toMatchObject({ ok: false });
    }
  });

  it('the word that plan prints', () => {
    expect(cleanUpStatus({ kind: 'ok', atCollect: 3 })).toBe('ok');
    expect(cleanUpStatus({ kind: 'missing' })).toBe('missing');
    expect(cleanUpStatus({ kind: 'not-checked', why: 'no Inbox list of changes' })).toBe('not checked: no Inbox list of changes');
  });
});
