import { describe, expect, it } from 'bun:test';
import { renderPeople } from './render-people.ts';

describe('printing the count of the people', () => {
  it('prints one JSON document with the counts', () => {
    const counts = { file: '/work/.marcel/memory/people.md', people: 12, added: 2, left: 1, counted: true, lookedUp: 9, noPerson: 1, stopped: null };

    expect(JSON.parse(renderPeople(counts))).toEqual(counts);
  });
});
