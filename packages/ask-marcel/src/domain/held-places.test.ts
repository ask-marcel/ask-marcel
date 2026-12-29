import { describe, expect, it } from 'bun:test';
import { chosenIn, heldPlacesOf, heldSourceIn, sameAddress } from './held-places.ts';

const SITE = 'https://contoso.example/sites/Budget%20team';

describe('a source of the store', () => {
  it('has its kind and id, its parts, and an address only when it is a site', () => {
    const site = { source: { kind: 'site', id: 's1', webUrl: SITE }, drives: { d1: {} } };
    const team = { source: { kind: 'team', id: 't1', webUrl: SITE }, channels: { c1: {} } };
    const mailbox = { source: { kind: 'mailbox', id: 'm1' }, drives: { d2: {} } };

    expect([site, team, mailbox].map((state) => heldSourceIn(JSON.stringify(state)))).toEqual([
      { kind: 'site', keys: ['site:s1', 'library:d1'], addresses: [SITE] },
      { kind: 'team', keys: ['team:t1', 'channel:c1'], addresses: [] },
      { kind: 'mailbox', keys: ['mailbox:m1', 'part of mailbox:d2'], addresses: [] },
    ]);
  });

  it('has no key and no address of a wrong kind, and is none with no kind', () => {
    expect(heldSourceIn(JSON.stringify({ source: { kind: 'site', id: 5, webUrl: 7 } }))).toEqual({ kind: 'site', keys: [], addresses: [] });
    expect(['', '{}', '{"source":{"kind":1,"id":"s1"}}'].map((text) => heldSourceIn(text))).toEqual([undefined, undefined, undefined]);
  });
});

describe('the places that the copy waits for', () => {
  it('are known by kind and id, or only by the words of the command', () => {
    const chosen = {
      sources: [{ kind: 'site', id: 's1', webUrl: SITE, parts: [{ id: 'd1' }] }],
      asked: [
        { kind: 'site', ask: { url: SITE, all: true } },
        { kind: 'team', ask: { id: 't1' } },
      ],
    };

    expect(chosenIn(JSON.stringify(chosen))).toEqual([
      { kind: 'site', keys: ['site:s1', 'library:d1'], addresses: [SITE] },
      { kind: 'site', keys: [`site:${SITE}`], addresses: [SITE] },
      { kind: 'team', keys: ['team:t1'], addresses: [] },
    ]);
  });

  it('are none in a file that is damaged or has no list', () => {
    expect(['', '{"sources":"x","asked":5}'].flatMap((text) => chosenIn(text))).toEqual([]);
  });
});

describe('two addresses', () => {
  it('are one in small or big letters, with a sign written in two ways, and with a last "/"', () => {
    const forms = [SITE, SITE.toUpperCase(), 'https://contoso.example/sites/budget team/'];

    expect(new Set(forms.map((form) => sameAddress(form)))).toEqual(new Set(['https:/contoso.example/sites/budget team']));
    expect([...heldPlacesOf([{ kind: 'site', keys: [], addresses: forms }]).addresses]).toHaveLength(1);
  });

  it('are two when only the place of a "/" makes them the same letters, and a "%" that means nothing stays', () => {
    expect(sameAddress('https://contoso.example/sites/ab')).not.toBe(sameAddress('https://contoso.example/sites/a/b'));
    expect(sameAddress('https://contoso.example/100%')).toBe('https:/contoso.example/100%');
  });
});
