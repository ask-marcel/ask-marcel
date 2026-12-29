import { describe, expect, it } from 'bun:test';
import { heldPlacesOf } from './held-places.ts';
import { answersText, joinedForDay, openPlaces, parseAnswers, parseFound } from './new-places.ts';
import type { Copy, FoundPlaces } from './new-places.ts';

const SITE = 'https://contoso.example/sites/budget';
const TODAY = '2026-12-08';
const NONE = parseAnswers('');
const copyOf = (...kinds: ReadonlyArray<string>): Copy => ({ kinds: new Set(kinds), held: heldPlacesOf([]) });

const foundIn = (fields: object): FoundPlaces => {
  const found = parseFound(JSON.stringify({ version: 1, ...fields }));
  if (found === undefined) throw new Error('the file is not read');
  return found;
};

describe('the file of the sync tool with values of a wrong kind', () => {
  it('gives no first look, and no place without a kind, an id and a name', () => {
    const wrong = [
      { kind: 1, id: 'a', name: 'A' },
      { kind: 'team', id: 2, name: 'B' },
      { kind: 'team', id: 'c', name: 3 },
      { id: 'd', name: 'D' },
    ];

    expect(foundIn({ firstLook: { at: 5, notCopied: '12' }, new: wrong, joined: 'x' })).toEqual({ firstLookAt: '', notCopied: 0, found: [], joined: [] });
  });

  it('gives a place with no place above it when that one has no kind or no id, and an empty name when it has none', () => {
    const plan = { kind: 'plan', id: 'p1', name: 'Launch', copy: [] };
    const parents = [
      { kind: 'team', id: 1 },
      { kind: 1, id: 't1' },
      { kind: 'team', id: 't1', name: 7 },
    ];
    const { found } = foundIn({ new: parents.map((parent) => ({ ...plan, parent })) });

    expect(found.map(({ above }) => above)).toEqual([undefined, undefined, { kind: 'team', id: 't1', name: '' }]);
  });
});

describe('the files of a team that come later', () => {
  it('are only the address of the site alone, and only of a team or a group', () => {
    const late = ['team', 'group', 'site'].map((kind) => ({ kind, id: kind, name: 'Budget', copy: ['--site-url', SITE] }));
    const whole = { kind: 'team', id: 'whole', name: 'Budget', copy: ['--site-url', SITE, '--team', 'whole'] };
    const alone = { kind: 'group', id: 'alone', name: 'Budget', copy: ['--group-id', 'alone'] };

    const { ask, sites } = openPlaces(foundIn({ new: [...late, whole, alone] }), NONE, copyOf('team', 'site'));

    expect([...ask, ...sites].map(({ id }) => id)).toEqual(['team/files', 'group/files', 'whole', 'alone', 'site']);
  });
});

describe('what is open', () => {
  it('a site says nothing of its files, and a kind that nobody knows is not asked', () => {
    const site = { kind: 'site', id: 's1', name: 'Canteen', copy: ['--site-url', SITE] };
    const strange = { kind: 'whiteboard', id: 'w1', name: 'Ideas', copy: ['--team', 'w1'] };
    const open = openPlaces(foundIn({ new: [site, strange] }), NONE, copyOf('site', 'team', 'whiteboard'));

    expect(open.sites.map(({ id, with: inside }) => [id, inside])).toEqual([['s1', []]]);
    expect(open.ask).toEqual([]);
  });

  it('a channel with no place above it is a part', () => {
    const open = openPlaces(foundIn({ new: [{ kind: 'channel', id: 'c1', name: 'Reviews' }] }), NONE, copyOf('team'));

    expect(open.parts).toEqual([{ id: 'c1', name: 'the channel Reviews' }]);
  });
});

describe('the answers of the owner', () => {
  it('lose what has a wrong kind, and an older yes with no kind, and the file has no empty lists', () => {
    const answers = parseAnswers(
      JSON.stringify({
        firstLookTold: 3,
        answers: { 'team:a': 'yes', b: 'perhaps', c: 'yes', d: 'no' },
        told: ['s1', 4],
        inPlan: { c1: 5, c2: TODAY },
        names: { t1: 'Budget', t2: 7 },
      })
    );

    expect(answers).toEqual({
      firstLookTold: '',
      answers: new Map([
        ['team:a', 'yes'],
        ['d', 'no'],
      ]),
      told: new Set(['s1']),
      inPlan: new Map([['c2', TODAY]]),
      names: new Map([['t1', 'Budget']]),
    });
    expect(answersText(NONE)).not.toMatch(/inPlan|names/);
  });
});

const partsOf = (count: number): FoundPlaces =>
  foundIn({
    joined: Array.from({ length: count }, (_, at) => ({ kind: 'channel', id: `c${at}`, name: `N${at}`, ...(at > 0 && { parent: { kind: 'team', id: 't', name: 'Sales' } }) })),
  });

describe('the line of the plan on new parts', () => {
  it('is not there with no part, names ten with no rest, and counts the eleventh', () => {
    expect(joinedForDay(partsOf(0), NONE, TODAY)).toEqual({ lines: [], after: NONE });
    expect(joinedForDay(partsOf(10), NONE, TODAY).lines[0]).toEndWith('the channel N9 (Sales)');
    expect(joinedForDay(partsOf(11), NONE, TODAY).lines[0]).toEndWith('the channel N9 (Sales) and 1 more');
  });

  it('stands also for a part with no place above it', () => {
    expect(joinedForDay(partsOf(1), NONE, TODAY).lines[0]).toEndWith('by itself: the channel N0 ()');
  });
});
