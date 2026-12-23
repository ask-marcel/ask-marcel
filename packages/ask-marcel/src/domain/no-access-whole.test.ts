import { describe, expect, it } from 'bun:test';
import { knownWholeText, parseKnownWhole, withSeen } from './no-access-whole.ts';

const CHAT = { sourceKind: 'chats', source: 'Chats', place: 'Budget chat' };
const CHANNEL = { sourceKind: 'team', source: 'Team one', place: 'General' };
const CURSOR = '2026-12-02T08:00:00.000Z';
const SEEN = '2026-12-03T09:00:00.000Z';
const NOW = new Date('2026-12-03T09:05:00.000Z');

describe('the full chats and channels with no access that the program already showed', () => {
  it('a place that is not known is fresh, and becomes known with the time of the collect', () => {
    expect(withSeen([], [CHAT], SEEN, CURSOR, NOW)).toEqual({ fresh: [CHAT], known: [{ ...CHAT, firstSeen: SEEN, lastSeen: SEEN }] });
  });

  it('a known place seen first before the cursor is not fresh, and its last time moves', () => {
    const known = [{ ...CHAT, firstSeen: '2026-11-30T09:00:00.000Z', lastSeen: '2026-12-01T09:00:00.000Z' }];

    expect(withSeen(known, [CHAT], SEEN, CURSOR, NOW)).toEqual({ fresh: [], known: [{ ...CHAT, firstSeen: '2026-11-30T09:00:00.000Z', lastSeen: SEEN }] });
  });

  it('a place seen first after the cursor is still fresh, so that a second changes of the same run shows it again', () => {
    const known = [{ ...CHAT, firstSeen: SEEN, lastSeen: SEEN }];

    expect(withSeen(known, [CHAT], SEEN, CURSOR, NOW).fresh).toEqual([CHAT]);
    expect(withSeen(known, [CHAT], SEEN, undefined, NOW).fresh).toEqual([CHAT]);
  });

  it('a place first seen at the cursor is not fresh, and two places of the same name in two sources are two places', () => {
    const atCursor = [{ ...CHAT, firstSeen: CURSOR, lastSeen: CURSOR }];
    const twoSources = [
      { ...CHAT, firstSeen: SEEN, lastSeen: SEEN },
      { ...CHAT, source: 'Team one', firstSeen: SEEN, lastSeen: SEEN },
      { ...CHAT, sourceKind: 'team', firstSeen: SEEN, lastSeen: SEEN },
      { ...CHANNEL, firstSeen: SEEN, lastSeen: SEEN },
    ];

    expect(withSeen(atCursor, [CHAT], SEEN, CURSOR, NOW).fresh).toEqual([]);
    expect(withSeen(twoSources, [], SEEN, CURSOR, NOW).known).toEqual(twoSources);
  });

  it('a known place that ask-marcel-office-sync did not give for 30 days goes, and one of 30 days or less stays', () => {
    const old = { ...CHANNEL, firstSeen: '2026-10-01T09:00:00.000Z', lastSeen: '2026-11-03T09:04:59.000Z' };
    const kept = { ...CHAT, firstSeen: '2026-10-01T09:00:00.000Z', lastSeen: '2026-11-03T09:05:00.000Z' };

    expect(withSeen([old, kept], [], SEEN, CURSOR, NOW)).toEqual({ fresh: [], known: [kept] });
  });

  it('the file of the known places reads back as it was written; a bad file or a bad entry is not known', () => {
    const known = [{ ...CHAT, firstSeen: SEEN, lastSeen: SEEN }];
    const badEntries = JSON.stringify({
      places: [
        { ...CHANNEL, firstSeen: 'soon', lastSeen: SEEN },
        { ...CHANNEL, place: 3, firstSeen: SEEN, lastSeen: SEEN },
        { ...CHANNEL, sourceKind: '', firstSeen: SEEN, lastSeen: SEEN },
        { place: 'General', firstSeen: SEEN, lastSeen: SEEN },
        { ...CHANNEL, source: '', firstSeen: SEEN, lastSeen: SEEN },
        { ...CHANNEL, firstSeen: 0, lastSeen: SEEN },
        'text',
        known[0],
      ],
    });

    expect(parseKnownWhole(knownWholeText(known))).toEqual(known);
    expect(knownWholeText(known).endsWith('}\n')).toBe(true);
    expect(parseKnownWhole(badEntries)).toEqual(known);
    expect(parseKnownWhole('{ not json')).toEqual([]);
    expect(parseKnownWhole(JSON.stringify({ places: 'none' }))).toEqual([]);
    expect(parseKnownWhole('')).toEqual([]);
  });
});
