import { describe, expect, it } from 'bun:test';
import { itemOf, TODAY } from '../test-helpers/page-world.ts';
import type { FirstPage, PageRow, TeamRow } from './first-page.ts';
import { checkFirstPage } from './first-page.ts';
import { parsePlanText } from './plan-text.ts';

const EMPTY: FirstPage = { now: [], decide: [], notes: [], team: [] };
const read = (firstPage: unknown): unknown => {
  const text = parsePlanText(JSON.stringify({ firstPage }));
  return text.ok ? text.value.firstPage : text.error.message;
};
const FORM = 'firstPage must be an object with now, decide, notes and team, and in each row only the fields of plan-commands.md';

describe('the field firstPage of the plan text', () => {
  it('comes back with each list; a list that is not there is empty', () => {
    const page = {
      now: [{ id: 1, text: 'Send it' }],
      decide: [{ id: 2, text: 'Accept?', advice: 'Yes' }],
      notes: [{ id: 3 }],
      team: [{ who: 'Ann', chat: 'c1', ids: [4, 5], text: 'Two points' }],
    };

    expect(read(page)).toEqual(page);
    expect(read({ now: [{ id: 1 }] })).toEqual({ ...EMPTY, now: [{ id: 1 }] });
    expect(read({})).toEqual(EMPTY);
    expect(parsePlanText('{}')).not.toHaveProperty('value.firstPage');
  });

  it('refuses a wrong form, also a field with a name that the page does not have: no text is dropped in silence', () => {
    const rows = [null, 3, [], {}, { id: '1' }, { id: 0 }, { id: 1.5 }, { id: 1, text: ' ' }, { id: 1, text: 2 }, { id: 1, title: 'Send it' }, { id: 1, advice: 'Yes' }];
    for (const row of rows) {
      expect([row, read({ now: [row] })]).toEqual([row, FORM]);
      expect([row, read({ notes: [row] })]).toEqual([row, FORM]);
    }
    const team = [
      { who: 'Ann' },
      { ids: [1] },
      { who: ' ', ids: [1] },
      { who: 'Ann', ids: [] },
      { who: 'Ann', ids: ['1'] },
      { who: 'Ann', ids: 1 },
      { who: 'Ann', ids: [1], chat: '' },
    ];
    for (const row of team) expect([row, read({ team: [row] })]).toEqual([row, FORM]);
    expect(read({ now: [{ id: 1 }, { id: 'two' }] })).toBe(FORM);
    expect(read({ team: [{ who: 'Ann', ids: [1, 'two'] }] })).toBe(FORM);
    for (const page of [null, 'x', [], { now: {} }, { today: [] }, { decide: [{ id: 1, advice: '' }] }]) expect([page, read(page)]).toEqual([page, FORM]);
  });
});

const ITEMS = [
  itemOf(1),
  itemOf(2),
  itemOf(3, { kind: 'decision', due: TODAY }),
  itemOf(4, { kind: 'waiting' }),
  itemOf(5, { state: 'done' }),
  itemOf(6, { kind: 'decision', due: '2026-12-09' }),
  itemOf(7, { kind: 'decision' }),
  itemOf(8, { kind: 'decision', due: '2026-12-01', state: 'dropped' }),
];
const adviceFor = (id: number): PageRow => ({ id, advice: 'Yes' });
const check = (page: Partial<FirstPage>): unknown => {
  const checked = checkFirstPage({ ...EMPTY, decide: [adviceFor(3)], ...page }, ITEMS, TODAY);
  return checked.ok ? checked.value : checked.error.message;
};
const rowsOf = (count: number, id = 100): ReadonlyArray<PageRow> => Array.from({ length: count }, (_, at) => ({ id: id + at }));
const decisionRows = (count: number, id: number): ReadonlyArray<PageRow> => rowsOf(count, id).map((row) => adviceFor(row.id));
const words = (count: number): string => Array.from({ length: count }, () => 'word').join(' ');

const two = (one: Partial<TeamRow>, other: Partial<TeamRow>): unknown =>
  check({
    team: [
      { who: 'Ann', ids: [4], ...one },
      { who: 'Ann', ids: [1], ...other },
    ],
  });
const refused = (who: string): string => `firstPage: ${who} has two rows in team: one open text for each chat (give the chat of each row, when they are two chats)`;

describe('the check of the first page against the items', () => {
  it('passes a page whose rows are open items, each one time', () => {
    const page = { now: [{ id: 1 }], decide: [adviceFor(3)], notes: [{ id: 2 }], team: [{ who: 'Ann', ids: [4] }] };

    expect(check(page)).toEqual(page);
  });

  it('leaves out the row of an item that closed since: a refresh starts from the choice of the last run', () => {
    const team = [
      { who: 'Ann', ids: [5, 4] },
      { who: 'Bob', ids: [5] },
    ];

    expect(check({ now: [{ id: 5 }, { id: 1 }], notes: [{ id: 5 }], decide: [adviceFor(3), adviceFor(8)], team })).toEqual({
      now: [{ id: 1 }],
      decide: [adviceFor(3)],
      notes: [],
      team: [{ who: 'Ann', ids: [4] }],
    });
  });

  it('refuses a number that is no item, an item with two rows, and a decision in another place', () => {
    expect(check({ now: [{ id: 41 }, { id: 42 }] })).toBe('firstPage: #41, #42 is no item');
    expect(check({ now: [{ id: 1 }, { id: 1 }], notes: [{ id: 1 }] })).toBe('firstPage: #1 is on the page two times: each item has one row');
    expect(check({ now: [{ id: 4 }], team: [{ who: 'Ann', ids: [4] }] })).toBe('firstPage: #4 is on the page two times: each item has one row');
    expect(check({ now: [{ id: 6 }] })).toBe('firstPage: #6 is a decision: its row goes in decide');
    expect(check({ decide: [adviceFor(3), adviceFor(1)] })).toBe('firstPage: #1 is in decide, and it is no decision');
  });

  it('refuses a page that leaves out a decision of today or a late one, as long as Decide has room', () => {
    const decisions = Array.from({ length: 11 }, (_, at) => itemOf(50 + at, { kind: 'decision', due: TODAY }));
    const items = [...ITEMS, ...decisions];

    expect(check({ decide: [] })).toBe('firstPage: #3 is a decision that is due today or late, and it is not in decide');
    expect(check({ decide: [adviceFor(3), adviceFor(7)] })).toMatchObject({ decide: [adviceFor(3), adviceFor(7)] });
    expect(checkFirstPage({ ...EMPTY, decide: decisionRows(10, 50) }, items, TODAY).ok).toBe(true);
    expect(checkFirstPage({ ...EMPTY, decide: decisionRows(9, 50) }, items, TODAY)).toMatchObject({
      error: { message: 'firstPage: #3, #59, #60 is a decision that is due today or late, and it is not in decide' },
    });
  });

  it('refuses a page that leaves out what the owner does today, as long as Now has room; a row in another part is enough', () => {
    const today = Array.from({ length: 8 }, (_, at) => itemOf(70 + at, { kind: at % 2 === 0 ? 'action' : 'task', due: TODAY }));
    const others = [itemOf(90, { due: '2026-12-07' }), itemOf(91, { due: '2026-12-09' }), itemOf(92, { kind: 'waiting', due: TODAY })];
    const problem = (page: Partial<FirstPage>): unknown => {
      const checked = checkFirstPage({ ...EMPTY, ...page }, [...today, ...others], TODAY);
      return checked.ok || checked.error.message;
    };

    expect(problem({ now: rowsOf(6, 70) })).toBe('firstPage: #76, #77 is due today and has no row: now has room for 1 more');
    expect(problem({ now: rowsOf(7, 70) })).toBe(true);
    expect(problem({ now: rowsOf(6, 70), notes: [{ id: 76 }], team: [{ who: 'Ann', ids: [77] }] })).toBe(true);
  });

  it('refuses a decision with no advice: the agent says what he recommends, or what he does not know', () => {
    const why = 'has no advice in decide: say what you recommend and why, or what the owner must know first';

    expect(check({ decide: [{ id: 3, text: 'Accept?' }, adviceFor(6), { id: 7 }] })).toBe(`firstPage: #3, #7 ${why}`);
  });

  it('refuses a second row for one chat, and lets a private and a group chat with the same person stand', () => {
    expect(two({ chat: 'c1' }, { chat: 'c1', who: 'Group Release' })).toBe(refused('Group Release'));
    expect(two({}, { who: ' ann ' })).toBe(refused(' ann '));
    expect(two({ chat: 'c1' }, {})).toBe(refused('Ann'));
    expect(two({}, { chat: 'c1' })).toBe(refused('Ann'));
    expect(two({ who: ' ANN' }, {})).toBe(refused('Ann'));
    expect(two({ chat: 'c1' }, { chat: 'c2' })).toHaveProperty('team.length', 2);
    expect(two({}, { who: 'Bob' })).toHaveProperty('team.length', 2);
  });

  it('refuses too many rows and too many words, with the count and the limit, and takes each limit itself', () => {
    const items = [...Array.from({ length: 12 }, (_, at) => itemOf(100 + at)), ...Array.from({ length: 12 }, (_, at) => itemOf(200 + at, { kind: 'decision' }))];
    const problem = (page: Partial<FirstPage>): unknown => {
      const checked = checkFirstPage({ ...EMPTY, ...page }, items, TODAY);
      return checked.ok || checked.error.message;
    };
    const team = (count: number): ReadonlyArray<TeamRow> => rowsOf(count).map(({ id }) => ({ who: `Person ${id}`, ids: [id] }));

    expect([problem({ now: rowsOf(7) }), problem({ decide: decisionRows(10, 200) }), problem({ notes: rowsOf(5) }), problem({ team: team(7) })]).toEqual([true, true, true, true]);
    expect(problem({ now: rowsOf(8) })).toBe('firstPage: now has 8 rows, and 7 is the most');
    expect(problem({ decide: decisionRows(11, 200) })).toBe('firstPage: decide has 11 rows, and 10 is the most');
    expect(problem({ notes: rowsOf(6) })).toBe('firstPage: notes has 6 rows, and 5 is the most');
    expect(problem({ team: team(8) })).toBe('firstPage: team has 8 rows, and 7 is the most');
    expect(problem({ now: [{ id: 100, text: words(25) }], decide: [{ id: 200, text: words(20), advice: words(15) }] })).toBe(true);
    expect(problem({ now: [{ id: 100, text: words(26) }] })).toBe('firstPage: #100 in now has 26 words, and 25 is the most');
    expect(problem({ decide: [{ id: 200, text: words(20), advice: words(16) }] })).toBe('firstPage: #200 in decide has 36 words, and 35 is the most');
    expect(problem({ notes: [{ id: 100, text: words(26) }], team: [{ who: 'Ann', ids: [101], text: words(26) }] })).toBe(
      'firstPage: #100 in notes has 26 words, and 25 is the most. Ann in team has 26 words, and 25 is the most'
    );
  });
});

describe('a field of a row that is null', () => {
  it('is named with its row, and with what to do', () => {
    expect(
      read({
        team: [
          { who: 'Ann', ids: [1] },
          { who: 'Bob', chat: null, ids: [2] },
        ],
      })
    ).toBe('firstPage: chat is null in row 2 of team: give it a text, or leave the field out');
    expect(read({ now: [{ id: null, text: null }], decide: [{ id: 2, advice: null }] })).toBe(
      'firstPage: id is null in row 1 of now: the row needs it. text is null in row 1 of now: give it a text, or leave the field out. advice is null in row 1 of decide: give it a text, or leave the field out'
    );
    expect(read({ team: [null, { who: 'Ann', ids: [1], title: null }] })).toBe('firstPage: title is null in row 2 of team: this row has no such field, leave it out');
    expect(read({ now: [{ id: 1, advice: null }] })).toBe('firstPage: advice is null in row 1 of now: this row has no such field, leave it out');
    expect(parsePlanText('{"firstPage":{"now":[{"id":1,"__proto__":null}]}}')).toEqual({
      ok: false,
      error: { message: 'firstPage: __proto__ is null in row 1 of now: this row has no such field, leave it out' },
    });
  });

  it('is no matter in the other fields of the text', () => {
    expect(parsePlanText('{"rows":[{"chat":null}]}')).toEqual({ ok: false, error: { message: 'rows must be a list of rows with start, type and text (end is optional)' } });
  });
});
