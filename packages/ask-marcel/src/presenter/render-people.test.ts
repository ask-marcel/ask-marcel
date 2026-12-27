import { describe, expect, it } from 'bun:test';
import { renderPeople, renderPeopleInput } from './render-people.ts';

describe('printing the count of the people', () => {
  it('prints one JSON document with the counts', () => {
    const counts = { file: '/work/.marcel/memory/people.md', people: 12, added: 2, left: 1, counted: true, lookedUp: 9, noPerson: 1, stopped: null };

    expect(JSON.parse(renderPeople(counts))).toEqual(counts);
  });

  it('prints the numbers of the lines with one name', () => {
    const counts = { file: 'people.md', people: 2, added: 0, left: 0, counted: true, lookedUp: 0, noPerson: 0, stopped: null, sameName: [[3, 9]] };

    expect(JSON.parse(renderPeople(counts))).toMatchObject({ sameName: [[3, 9]] });
  });
});

describe('printing what `people --input` did', () => {
  it('prints one JSON document with each refused operation', () => {
    const answer = { file: '/work/.marcel/memory/people.md', people: 12, done: 1, refused: [{ at: 2, why: 'the address is not on the list' }] };

    expect(JSON.parse(renderPeopleInput(answer))).toEqual(answer);
  });
});
