import { describe, expect, it } from 'bun:test';
import { itemOf, meetingOf, TODAY, viewOf } from '../test-helpers/page-world.ts';
import { countsIn, LATER, pageOf, sectionIn, textWith, weekOf } from '../test-helpers/week-world.ts';
import type { Item } from './items.ts';
import { renderWeek } from './week-file.ts';

describe('the first page with the rows that the agent chose', () => {
  const items = [
    itemOf(12, { due: TODAY, title: 'Send the offer. Check before the send: the price', links: { draft: 'https://example.test/d/12', context: '.marcel/context/a.md' } }),
    itemOf(13, { due: '2026-12-04', title: 'Sign the travel request' }),
    itemOf(14, { due: '2026-12-03' }),
    itemOf(31, { kind: 'decision', due: TODAY, title: 'Accept 5 % less?', links: { context: '.marcel/context/b.md' } }),
    itemOf(32, { kind: 'decision', due: '2026-12-04' }),
    itemOf(33, { kind: 'decision' }),
    itemOf(46, { title: 'Ask for a quote for the chairs' }),
    itemOf(51, { kind: 'waiting', who: 'Nina Berg', due: TODAY }),
    itemOf(52, { kind: 'waiting', who: 'Nina Berg' }),
    itemOf(61, { kind: 'waiting', due: '2026-12-02' }),
    ...LATER,
  ];
  const firstPage = {
    now: [{ id: 12, text: 'Send the offer before 17:00' }, { id: 13 }],
    decide: [
      { id: 31, text: 'Accept 5 % less for two years?', advice: 'Yes: the margin holds' },
      { id: 32, advice: 'Ask Ann first' },
    ],
    notes: [{ id: 46 }],
    team: [{ who: 'Nina Berg', chat: 'c1', ids: [51, 52], text: 'Test report | date of the training' }],
  };

  it('shows its five parts in their order, each item with its number, its links and what is not on the page', () => {
    const meetings = [
      meetingOf('E2', '2026-12-08T06:00:00Z', '2026-12-08T06:30:00Z', 'Fabrikam | contract'),
      meetingOf('E1', '2026-12-08T01:30:00Z', '2026-12-08T02:00:00Z', 'Team round'),
      meetingOf('E3', '2026-12-08T05:30:00Z', '2026-12-08T06:00:00Z', '[DRAFT] Prep contract'),
      meetingOf('E4', '2026-12-09T05:30:00Z', '2026-12-09T06:00:00Z', 'Tomorrow'),
    ];
    const text = textWith(firstPage, {
      summary: ' A day for\nthe offer. ',
      needToKnow: ['**Deadline** on Thursday', 'Two', 'Three', 'Four'],
      meetingNotes: { E2: 'bring two questions' },
    });
    const { plan, firstPage: how } = weekOf({ items, meetings, text, textsFile: 'teams-texts-2026-12-08.md' });
    const page = plan.split('\n# Annex\n', 1)[0] ?? '';

    const contract = String.raw`Fabrikam \| contract`;
    expect(how).toBe('chosen');
    expect(page.split('\n')).toEqual([
      '# Plan, Tuesday 2026-12-08',
      '',
      'Updated **10:00** · **70 open items**: 7 here, all 70 in the [annex](#annex)',
      '',
      'A day for the offer.',
      '',
      '- **Deadline** on Thursday',
      '- Two',
      '- Three',
      '- More facts: **1**, in the [annex](#annex), "Need to know".',
      '',
      '## Now',
      '',
      '| Id | Do | Ready |',
      '|---|---|---|',
      '| #12 | Send the offer before 17:00. **Check before the send:** see the annex | [draft](https://example.test/d/12), [context](.marcel/context/a.md) |',
      '| #13 | Sign the travel request (due 2026-12-04, late) |  |',
      '',
      'Also due today or late: **1**, in the [annex](#annex), "Actions today".',
      '',
      '## Decide',
      '',
      'Answer in the chat with the number, for example "#31 yes".',
      '',
      '| Id | Question | My advice | By |',
      '|---|---|---|---|',
      '| #31 | Accept 5 % less for two years? ([context](.marcel/context/b.md)) | Yes: the margin holds | 2026-12-08 |',
      '| #32 | Item 32 | Ask Ann first | 2026-12-04 |',
      '',
      'Other decisions: **1**, in the [annex](#annex), "Decisions for you".',
      '',
      '## Meetings',
      '',
      '| Time | Meeting | Note |',
      '|---|---|---|',
      '| 09:30–10:00 | Team round |  |',
      `| 14:00–14:30 | ${contract} | bring two questions |`,
      '',
      '## Notes to self',
      '',
      '- #46 Ask for a quote for the chairs',
      '',
      '## Team',
      '',
      'The texts are ready to post: [teams-texts-2026-12-08.md](teams-texts-2026-12-08.md).',
      '',
      '| Who | What | Items |',
      '|---|---|---|',
      String.raw`| Nina Berg | Test report \| date of the training | #51 #52 |`,
      '',
      'Also to chase today or late: **1**, in the [annex](#annex), "Waiting on others".',
      '',
      'Later: **60**, in the [annex](#annex).',
      '',
      'Write your own remarks in [Your notes](#your-notes), the last section.',
      '',
    ]);
  });

  it('a wrong choice refuses the text, and an item that closed since leaves the page', () => {
    const wrong = viewOf({ items, text: textWith({ now: [...firstPage.now, { id: 9999 }], decide: firstPage.decide }) });
    const closed = items.map((item): Item => (item.id === 13 ? { ...item, state: 'done' } : item));

    expect(renderWeek(wrong, '')).toEqual({
      ok: false,
      error: { message: 'firstPage: #9999 is no item' },
    });
    const page = pageOf({ items: closed, text: textWith(firstPage) });
    expect(sectionIn(page, 'Now')).not.toContain('#13');
  });

  it('a page over 700 words is refused, with the count of the words that must go', () => {
    const decisions = Array.from({ length: 10 }, (_, at) => itemOf(200 + at, { kind: 'decision', title: 'Choose' }));
    const actions = Array.from({ length: 7 }, (_, at) => itemOf(300 + at, { title: 'Do' }));
    const people = Array.from({ length: 7 }, (_, at) => itemOf(400 + at, { kind: 'waiting' }));
    const text = 'word '.repeat(24).trim();
    const chosen = {
      decide: decisions.map(({ id }) => ({ id, text, advice: 'word '.repeat(11).trim() })),
      now: actions.map(({ id }) => ({ id, text })),
      team: people.map(({ id }) => ({ who: `P${id}`, ids: [id], text })),
    };
    const view = viewOf({ items: [...decisions, ...actions, ...people, ...LATER], text: textWith(chosen) });
    const week = renderWeek(view, '');

    expect(week.ok || week.error.message).toMatch(/^firstPage: the page has 776 words, and 700 is the most: take out 76 words$/);
  });
});

describe('what the first page never hides', () => {
  it('the sign-in, a background update that stopped, the age of the copy and each source that was not updated', () => {
    const page = pageOf({
      items: LATER,
      signIn: { status: 'needs-owner' },
      stopped: 'The background update stopped',
      copyAge: { at: '2026-12-08T01:55:00Z', restAsOf: '2026-12-07T22:00:00Z' },
      sources: [
        { source: 'ask-marcel-office-sync', status: 'busy', reason: 'a sync runs' },
        { source: 'tickets', status: 'failed' },
        { source: 'orders', status: 'done' },
      ],
      failed: { sources: [{ kind: 'planner', source: 'Planner', reason: 'x', since: '2026-12-08T01:00:00Z', exact: true, readTo: '2026-12-08T01:00:00Z' }] },
    });
    const [head = ''] = page.split('\n## ', 1);

    expect(head).toStartWith('# Plan, Tuesday 2026-12-08\n\n**Ask Marcel needs you to sign in.**');
    expect(head).toContain('\n**The background update stopped**\n');
    expect(head).toContain('\n- Data as of: 09:55 for mail, calendar, chats and tasks. All the rest: 06:00\n');
    expect(head).toMatch(/\n- \*\*Not updated:\*\* ask-marcel-office-sync, tickets, .*Planner.*\. The \[annex\]\(#annex\) says why\.\n/);
    expect(head).not.toContain('orders');
  });

  it('gives a count of the other messages on the copy and the plugins', () => {
    const receipt = {
      at: '2026-12-08T01:10:00.000Z',
      noReceipt: null,
      plugins: [],
      entries: [{ name: 'team-goals', hash: 'b', result: 'failed', proof: null, why: 'locked' }],
    } as const;
    const page = pageOf({ items: LATER, storeZone: ['one'], hasCutChats: true, receipt });

    expect(page).toContain('\n- Messages on the copy of your data and the plugins: **3**, at the start of the [annex](#annex) and in "Need to know".\n');
    expect(pageOf({ items: LATER, slowPlugins: 'The plugin tickets took 9 minutes.' })).toContain('the plugins: **1**,');
    expect(pageOf({ items: LATER })).not.toContain('Messages on the copy');
  });

  it('has the counts of the mail that was not read, three at most, and says where the others are', () => {
    const counts = ['- **Not in your copy yet: 35 folders of your mailbox.**', '- two', '- three', '- four', '- five'];
    const headWith = (count: number): string => pageOf({ items: LATER, waitingMail: counts.slice(0, count), notReadMail: counts.slice(0, count) });

    expect(headWith(5)).toContain(
      `\n\n${counts.slice(0, 3).join('\n')}\n- **Not in your copy yet:** and 2 more, in the [annex](#annex).\n- Messages on the copy of your data and the plugins: **5**,`
    );
    expect(headWith(3)).toContain(`\n\n${counts.slice(0, 3).join('\n')}\n- Messages on the copy`);
    expect(pageOf({ items: LATER })).not.toContain('Not in your copy yet');
  });

  it('a calendar that is not there: no word of a free day', () => {
    const firstCopy = { awaited: [], refused: [], arrived: [], noCalendar: 'refused' } as const;

    expect(sectionIn(pageOf({ items: LATER }), 'Meetings')).toBe('No meeting today.');
    expect(sectionIn(pageOf({ items: LATER, firstCopy }), 'Meetings')).not.toContain('No meeting');
    expect(sectionIn(pageOf({ items: LATER, firstCopy }), 'Meetings').length).toBeGreaterThan(20);
  });

  it('nothing due and no decision: one plain line for each', () => {
    const page = pageOf({ items: LATER });

    expect(sectionIn(page, 'Now')).toBe('Nothing is due today.');
    expect(sectionIn(page, 'Decide')).toBe('No open decision.');
    expect(page).not.toContain('## Team');
  });

  it('an attachment that was not read, and a check before the send, stay in a short text', () => {
    const items = [
      itemOf(1, { title: 'Read the contract (attachment not read)' }),
      itemOf(2, { title: 'Send it. CHECK BEFORE THE SEND: the date' }),
      itemOf(3, { title: 'Send that. Check before the send: the date' }),
      ...LATER,
    ];
    const now = [
      { id: 1, text: 'Read the contract.' },
      { id: 2, text: 'Send it' },
      { id: 3, text: 'Send that, check before the send: the date' },
    ];
    const section = sectionIn(pageOf({ items, text: textWith({ now }) }), 'Now');

    expect(section).toContain('| #1 | Read the contract. **Attachment not read** |');
    expect(section).toContain('| #2 | Send it. **Check before the send:** see the annex |');
    expect(section).toContain('| #3 | Send that, check before the send: the date |');
  });

  it('a row with no text has the titles of its items, and each note stands on its own line', () => {
    const items = [itemOf(1, { kind: 'waiting', title: 'The order' }), itemOf(2, { title: 'The date' }), itemOf(3), itemOf(4), itemOf(5, { state: 'done' }), ...LATER];
    const page = pageOf({ items, text: textWith({ notes: [{ id: 3 }, { id: 4 }], team: [{ who: 'Ann', ids: [1, 2] }] }) });

    expect(sectionIn(page, 'Team')).toContain('| Ann | The order; The date | #1 #2 |');
    expect(sectionIn(page, 'Notes to self')).toBe('- #3 Item 3\n- #4 Item 4');
    expect(page).toContain('**64 open items**: 4 here, all 64 in');
    expect(countsIn(page)).toBe(60);
  });

  it('an item with no date is never called "later": the page asks to look at it', () => {
    const items = [itemOf(1, { title: 'Customer waits for an answer, urgent' }), itemOf(2, { kind: 'waiting' }), itemOf(3, { kind: 'decision' }), ...LATER];
    const page = pageOf({ items, text: textWith({ decide: [{ id: 3, advice: 'Yes' }] }) });

    expect(page).toContain('\n\nLater: **60**, in the [annex](#annex).\n\nWith no date: **2**, look at them in the [annex](#annex).\n\nWrite your own remarks');
    expect(countsIn(page)).toBe(62);
    expect(pageOf({ items: LATER })).not.toContain('With no date');
    expect(pageOf({ items: items.map((item): Item => ({ ...item, due: null })) })).not.toContain('\nLater: ');
  });

  it('gives the date of each row that is not for today, in Now, in the notes and in Team', () => {
    const items = [
      itemOf(1, { title: 'A', due: '2026-12-10' }),
      itemOf(2, { title: 'B', due: '2026-12-01' }),
      itemOf(3, { title: 'C', due: TODAY }),
      itemOf(4, { title: 'D', due: '2026-12-11' }),
      ...[
        [5, '2026-12-02'],
        [6, TODAY],
        [7, '2026-12-12'],
        [8, '2026-12-03'],
      ].map(([id, due]) => itemOf(Number(id), { kind: 'waiting', due: String(due) })),
      ...LATER,
    ];
    const team = [
      { who: 'Ann', ids: [5, 6, 7], text: 'Three points' },
      { who: 'Bob', ids: [8], text: 'The order' },
    ];
    const page = pageOf({ items, text: textWith({ now: [{ id: 1, text: 'Call the bank' }, { id: 2 }, { id: 3 }], notes: [{ id: 4 }], team }) });

    expect(sectionIn(page, 'Now')).toContain('| #1 | Call the bank (due 2026-12-10) |  |\n| #2 | B (due 2026-12-01, late) |  |\n| #3 | C |  |');
    expect(sectionIn(page, 'Notes to self')).toBe('- #4 D (due 2026-12-11)');
    expect(sectionIn(page, 'Team')).toContain(
      '| Ann | Three points | #5 (due 2026-12-02, late), #6 (today), #7 (due 2026-12-12) |\n| Bob | The order | #8 (due 2026-12-03, late) |'
    );
  });

  it('a row of Team keeps the warnings of its items', () => {
    const items = [
      itemOf(1, { kind: 'waiting', title: 'The contract (attachment not read)' }),
      itemOf(2, { title: 'Send it. Check before the send: the date' }),
      itemOf(3, { kind: 'waiting', title: 'The plan (attachment not read)' }),
      ...LATER,
    ];
    const team = [
      { who: 'Ann', ids: [1, 2, 3], text: 'Contract and date' },
      { who: 'Bob', ids: [1003] },
    ];
    const section = sectionIn(pageOf({ items, text: textWith({ team }) }), 'Team');

    expect(section).toContain('| Ann | Contract and date. **Check before the send:** see the annex **Attachment not read** | #1 #2 #3 |');
    expect(section).not.toContain('Bob | Item 3. **');
  });

  it('a summary that starts as a heading makes no heading: not a second annex, and not a second place for the notes', () => {
    for (const summary of ['# Annex', '## Your notes', '  ###### Your notes\nPlease read.']) {
      const page = pageOf({ items: LATER, text: textWith({}, { summary }) });

      expect([summary, page.split('\n').filter((line) => /^#+ (?:Annex|Your notes)/.test(line))]).toEqual([summary, []]);
      expect(page).toMatch(/\n(?:Annex|Your notes)/);
    }
    expect(pageOf({ items: LATER, text: textWith({}, { summary: '#12 goes first' }) })).toContain('\n#12 goes first\n');
    expect(pageOf({ items: LATER, text: textWith({}, { summary: 'The C# course' }) })).toContain('\nThe C# course\n');
  });

  it('three facts have no line on more facts, and a full stop inside a text is no end of it', () => {
    const items = [itemOf(1, { title: 'Read v. 2 (attachment not read)' }), ...LATER];
    const page = pageOf({ items, text: textWith({ now: [{ id: 1, text: 'Read v. 2' }] }, { needToKnow: ['A', 'B', 'C'] }) });

    expect(page).toContain('\n- C\n\n## Now');
    expect(page).toContain('| Read v. 2. **Attachment not read** |');
  });

  it('names what is due today and does not fit in Now, apart from what is only late', () => {
    const items = [...Array.from({ length: 9 }, (_, at) => itemOf(at + 1, { due: TODAY })), itemOf(20, { due: '2026-12-01' }), ...LATER];

    expect(sectionIn(pageOf({ items }), 'Now')).toEndWith('Also due today or late: **3**, 2 of them today, in the [annex](#annex), "Actions today".');
  });

  it('names the decisions that are due and do not fit', () => {
    const items = [...Array.from({ length: 14 }, (_, at) => itemOf(at + 1, { kind: 'decision', due: at < 12 ? TODAY : null })), ...LATER];

    expect(sectionIn(pageOf({ items }), 'Decide')).toEndWith('Other decisions: **4**, 2 of them due today or late, in the [annex](#annex), "Decisions for you".');
  });
});

const teamFor = (...items: ReadonlyArray<Item>): string => {
  const text = textWith({ team: [{ who: 'Ann', text: 'Points', ids: items.map(({ id }) => id) }] });
  return sectionIn(pageOf({ items: [...items, ...LATER], text }), 'Team');
};

it('an item of Team that is there because of today says so, and not its deadline in two weeks', () => {
  const far = { kind: 'waiting', who: 'Ann', deadline: '2026-12-22' } as const;
  const mixed = [itemOf(1, { ...far, due: TODAY }), itemOf(2, { ...far, due: '2026-12-04' }), itemOf(3, { ...far, due: null })];

  expect(teamFor(...mixed)).toContain('| #1 (today), #2 (due 2026-12-04, late), #3 (deadline 2026-12-22) |');
  expect(teamFor(itemOf(1, { ...far, due: TODAY }))).toContain('| Points | #1 |');
  expect(teamFor(itemOf(1, { ...far, due: TODAY, deadline: '2026-12-09' }))).toContain('| #1 (deadline 2026-12-09) |');
});
