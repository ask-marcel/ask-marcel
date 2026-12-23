import { describe, expect, it } from 'bun:test';
import { asUntold, parseUntold, untoldText, withNoAccess, withUntold } from './no-access-whole.ts';

const placeOf = (place: string): { readonly sourceKind: string; readonly source: string; readonly place: string } => ({ sourceKind: 'chats', source: 'Chats', place });
const [BUDGET, LUNCH] = [placeOf('Budget'), placeOf('Lunch')];
const SEEN = '2026-12-03T09:00:00.000Z';

describe('the chats and channels with no access that no plan named yet', () => {
  it('one that the store does not give now waits while it is known, and goes with the record of it', () => {
    const known = [{ ...BUDGET, firstSeen: SEEN, lastSeen: SEEN }];

    const untold = [asUntold(BUDGET), asUntold(LUNCH)];
    expect(withUntold({ fresh: [], known }, [], untold, { startedAt: SEEN, pending: '' })).toEqual({ fresh: [], untold: [asUntold(BUDGET)] });
  });

  it('one that the store gives again is fresh, and stays in the list one time', () => {
    const known = [{ ...BUDGET, firstSeen: SEEN, lastSeen: SEEN }];

    expect(withUntold({ fresh: [], known }, [BUDGET], [asUntold(BUDGET)], { startedAt: SEEN, pending: '' })).toEqual({ fresh: [BUDGET], untold: [asUntold(BUDGET)] });
  });

  it('the file reads back as it was written; a damaged one, or a bad entry, has none', () => {
    const told = { ...BUDGET, shownIn: SEEN, closed: true };
    const untold = [told, asUntold(LUNCH)];
    expect(parseUntold(untoldText(untold))).toEqual(untold);
    expect(untoldText([]).endsWith('}\n')).toBe(true);
    expect(parseUntold('{ not json')).toEqual([]);
    expect(parseUntold(JSON.stringify({ places: 'none' }))).toEqual([]);
    expect(parseUntold(JSON.stringify({ places: [null, { ...BUDGET, place: '' }, LUNCH] }))).toEqual([asUntold(LUNCH)]);
  });

  it('the digest names thirty of them with no count', () => {
    const digest = withNoAccess(
      '# T\n\nend',
      Array.from({ length: 30 }, (_, index) => placeOf(`Chat ${index}`))
    );

    expect(digest).toContain('- Chats: Chat 29\n\nDo not');
    expect(withNoAccess('# T\n\nend', [])).toBe('# T\n\nend');
  });
});
