import { describe, expect, it } from 'bun:test';
import { itemNumbersIn } from './plan-file.ts';

// A number counts only in a row that the program writes for an item. The number of a ticket is no item.
const DAY = '## Monday 2026-12-07 (plan made 09:00)';

describe('the numbers of the items in a plan', () => {
  it.each(['## Your tasks — next days', '## Decisions for you', '## Waiting on others'])('come from each row of the table "%s"', (title) => {
    expect(itemNumbersIn(`${title}\n\n| # | Due |\n|---|---|\n| #7 | 2026-12-08 |\n| #123 | see | #55 | |`)).toEqual([7, 123]);
  });

  it('a table title with spaces after it, and Windows line ends, count too', () => {
    expect(itemNumbersIn('## Decisions for you  \r\n\r\n| #9 | x |\r\n')).toEqual([9]);
  });

  it('come from the list "Actions today:" of a day, and from nothing before it', () => {
    expect(itemNumbersIn(`${DAY}\n\n- #77 a ticket\n\nActions today:\n\n- #8 Call Kim\n- #456 Read it, see - #99 there`)).toEqual([8, 456]);
  });

  it('come from that list also when it stands right under the day', () => {
    expect(itemNumbersIn(`${DAY}\nActions today:\n- #8 Call Kim\n`)).toEqual([8]);
  });

  it('a row with a number in another column is no row of an item', () => {
    expect(itemNumbersIn('## Waiting on others\n\n| Kim | #55 | x |\n')).toEqual([]);
  });

  it('a day without that list has none, also when its last line looks like one', () => {
    expect(itemNumbersIn(`${DAY}\n\n- #76 a ticket\n- #77 a ticket`)).toEqual([]);
  });

  it('the notes of the owner have none', () => {
    expect(itemNumbersIn('## Waiting on others\n\n| #3 | x |\n\n## Your notes\n\n## Decisions for you\n\n| #45123 | x |')).toEqual([3]);
  });
});
