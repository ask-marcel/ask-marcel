import { describe, expect, it } from 'bun:test';
import { renderNewPlaces } from './render-new-places.ts';

describe('the output of new-places', () => {
  it('is one JSON document, for the question and for the answer', () => {
    const question = { ask: [{ id: 't1', kind: 'team', name: 'Budget', with: ['its files'] }], sitesToTell: 1, sites: [{ id: 's1', name: 'Canteen' }], parts: [] };
    const answer = { copying: ['Budget'], never: [], startedAt: '2026-12-02T08:00:00.000Z' };

    expect([question, answer].map((view): unknown => JSON.parse(renderNewPlaces(view)))).toEqual([question, answer]);
  });
});
