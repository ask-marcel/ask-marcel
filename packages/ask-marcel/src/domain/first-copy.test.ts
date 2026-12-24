import { describe, expect, it } from 'bun:test';
import type { Awaited, FirstCopy } from './first-copy.ts';
import { isInFirstCopy, isPlace, parseFirstCopy, whyMissing } from './first-copy.ts';

const DAYS = ['2026-11-28', '2026-11-29', '2026-11-30'];
const copyOf = (sources: ReadonlyArray<unknown>, asked: unknown = []): FirstCopy | undefined => parseFirstCopy(JSON.stringify({ sources, asked }));
const missingIn = (sources: ReadonlyArray<unknown>, asked?: unknown): ReadonlyArray<Awaited> => copyOf(sources, asked)?.missing ?? [];

describe('the rows of the problem file about a source that is not in the copy yet', () => {
  it.each([
    ['chats', 'Chats'],
    ['group', 'Group inboxes'],
    ['lists', 'SharePoint lists'],
    ['notebook', 'OneNote'],
    ['plan', 'Planner'],
    ['site', 'SharePoint sites'],
    ['team', 'Teams'],
    ['todo', 'To Do'],
  ])('a whole kind %s has its folder %s as the source of its row', (kind, folder) => {
    const copy = copyOf([], [{ kind, name: `every ${kind}` }]);

    expect([folder, 'Another', `every ${kind}`].map((source) => isInFirstCopy(copy, { kind, source }))).toEqual([true, false, false]);
  });

  it('a source has each row of its own, and a part of a source only the rows of that part', () => {
    const copy = copyOf([
      { kind: 'team', name: 'Sales' },
      { kind: 'team', name: 'North', parts: [{ name: 'my library plan' }] },
      { kind: 'site', name: 'Offers', refused: DAYS },
    ]);
    const isIn = (kind: string, source: string, part?: string): boolean => isInFirstCopy(copy, { kind, source, ...(part !== undefined && { part }) });

    expect([isIn('team', 'Sales'), isIn('team', 'Sales', 'General'), isIn('site', 'Offers', 'library Documents')]).toEqual([true, true, true]);
    expect([isIn('team', 'North', 'channel my library plan'), isIn('team', 'North', 'my library plan')]).toEqual([true, true]);
    expect([isIn('team', 'North'), isIn('team', 'North', 'my plan'), isIn('site', 'Sales'), isIn('team', 'Sales!')]).toEqual([false, false, false, false]);
    expect(isInFirstCopy(undefined, { kind: 'team', source: 'Sales' })).toBe(false);
  });
});

describe('the list of the sync tool', () => {
  it('only an entry of the asked lists stands for every source of a kind, and only by its first word', () => {
    const team = { kind: 'team', name: 'every team' };
    const asked = [team, { kind: 'todo', name: 'not every day' }, { kind: 'lists', name: 'the lists of every site' }];

    expect(missingIn([team], asked).map(({ isList }) => isList === true)).toEqual([false, true, false, true]);
  });

  it('parts that are no list, and a part with no name, are no parts', () => {
    const sources = [
      { kind: 'team', name: 'Sales', parts: 'x' },
      { kind: 'team', name: 'North', parts: [{ name: '' }, null, { name: 'Deals' }] },
    ];

    expect(missingIn(sources, 7).map(({ name }) => name)).toEqual(['Sales', 'North (Deals)']);
  });

  it('a chat or a channel has a list of its own, and a library or a whole team has none', () => {
    const parts = [{ name: 'One' }];
    const sources = [
      { kind: 'chats', name: 'Chats', parts },
      { kind: 'team', name: 'Sales', parts },
      { kind: 'site', name: 'Offers', parts },
      { kind: 'team', name: 'North' },
    ];

    expect(missingIn(sources, [{ kind: 'team', name: 'every team', of: parts }]).map((one) => isPlace(one))).toEqual([true, true, false, false, false]);
  });
});

describe('why a source is not there', () => {
  const [OWN, OTHER] = [
    'Microsoft refused the access. Perhaps it is switched off for your account. Ask Marcel tries again by itself.',
    'Microsoft refused the access. Ask its owner to give you access.',
  ];

  it.each([
    ['mailbox', undefined, OWN],
    ['calendar', undefined, OWN],
    ['todo', undefined, OWN],
    ['chats', undefined, OWN],
    ['chats', 'Offsite', OTHER],
    ['team', undefined, OTHER],
  ])('%s with the part %s', (kind, part, why) => {
    expect(whyMissing({ kind, reason: 'failed at listAll: Access denied (HTTP 403)', ...(part !== undefined && { part }) })).toBe(why);
  });

  it('only the start of a reason says that no update came to it', () => {
    const next = 'Ask Marcel did not come to it yet. It goes on by itself.';
    const reasons = ['', 'failed at sync: not in the copy yet, and this run did not ask for it', 'the item is not in the copy yet', 'it failed at sync: not in the copy yet'];

    expect(reasons.map((reason) => whyMissing({ kind: 'team', reason }) === next)).toEqual([true, true, false, false]);
  });
});
