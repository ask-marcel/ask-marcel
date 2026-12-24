import { describe, expect, it } from 'bun:test';
import type { AskedSource } from './asked-source.ts';
import { asAwaited, askedSourcesOf, holesOf, isInList, parseWaiting, waitingText } from './asked-source.ts';

const isIn = (source: AskedSource | undefined, name: string): boolean => source !== undefined && isInList(JSON.stringify({ sources: [{ kind: 'team', name }], asked: [] }), source);

describe('a source that a set-up asked for', () => {
  it('each flag that names one source has its kind, and words for the owner', () => {
    const named = [
      ['--team', 'Sales', 'team', 'Sales'],
      ['--todo-list', 'Home', 'todo', 'Home'],
      ['--notebook', 'Notes', 'notebook', 'Notes'],
      ['--plan', 'Launch', 'plan', 'Launch'],
      ['--lists', 'Prices', 'lists', 'Prices'],
      ['--site-url', 'https://example.test/x', 'site', 'https://example.test/x'],
      ['--site-id', 'x1', 'site', 'one SharePoint site'],
      ['--group-id', 'x2', 'group', 'one group inbox'],
      ['--chat', 'x3', 'chats', 'one chat'],
    ];

    const found = askedSourcesOf(named.flatMap(([flag = '', value = '']) => [flag, value]));

    expect(found.map(({ flags, kind, name }) => [...flags, kind, name])).toEqual(named);
  });

  it('a flag with no value and one that the program does not know are none', () => {
    expect(askedSourcesOf(['Sales', '--team', '--unknown', 'x'])).toEqual([]);
  });

  it('only one that stands for every source of its kind is a list', () => {
    const awaited = askedSourcesOf(['--mailbox', '--teams', 'all', '--team', 'Sales']).map((one) => asAwaited(one));

    expect(awaited).toEqual([
      { kind: 'mailbox', name: 'Mailbox', reason: '', source: 'Mailbox' },
      { kind: 'team', name: 'every team', reason: '', source: 'every team', isList: true },
      { kind: 'team', name: 'Sales', reason: '', source: 'Sales' },
    ]);
  });

  it('the list of the sync tool names it by its name or its value, and never by its flag or by the word all', () => {
    const [every, one] = askedSourcesOf(['--teams', 'all', '--team', 'Sales']);

    expect([isIn(every, 'every team'), isIn(one, 'Sales')]).toEqual([true, true]);
    expect([isIn(every, 'all'), isIn(every, '--teams'), isIn(one, '--team'), isIn(one, 'North')]).toEqual([false, false, false, false]);
  });
});

const namesOf = (sources: ReadonlyArray<AskedSource>): ReadonlyArray<unknown> => sources.map(({ name, since }) => [name, since]);

describe('the sources that an older sync tool forgot', () => {
  const day = '2026-12-01T07:00:00.000Z';

  it('of the first set-up they are what it asked for, with its day', () => {
    const holes = holesOf({ sources: ['--teams', 'all', '--calendar', '--team', 'Sales'], startedAt: day, isFirst: true }, new Set(['Calendar']));

    expect(namesOf(holes)).toEqual([['every team', day]]);
  });

  it('after a later set-up the four sources of each first start count too, and no day is known', () => {
    const holes = holesOf({ sources: ['--teams', 'all'], startedAt: day, isFirst: false }, new Set(['Mailbox']));

    expect(namesOf(holes)).toEqual([
      ['Calendar', undefined],
      ['every To Do list', undefined],
      ['Chats', undefined],
      ['every team', undefined],
    ]);
  });
});

describe('the file of the sources that wait', () => {
  it('keeps each source with its day, and one with no day without it', () => {
    const [known, unknown] = [askedSourcesOf(['--team', 'Sales'], '2026-12-01T07:00:00.000Z'), askedSourcesOf(['--todo-lists', 'all'])];
    const waiting = { sources: [...known, ...unknown], settled: '2026-12-02T07:00:00.000Z' };

    const text = waitingText(waiting);

    expect(JSON.parse(text)).toEqual({
      waiting: [
        ['--team', 'Sales'],
        ['--todo-lists', 'all'],
      ],
      settled: '2026-12-02T07:00:00.000Z',
      since: { '--team Sales': '2026-12-01T07:00:00.000Z' },
    });
    expect(parseWaiting(text)).toEqual(waiting);
  });
});
