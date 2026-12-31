import { expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { readItemBook } from './items.ts';

const HOME = 'work/.marcel';
const reasonFor = async (text: string): Promise<string | undefined> => {
  const book = await readItemBook(createFilesFake({ texts: { [`${HOME}/items.json`]: text } }), HOME);
  return book.ok ? undefined : book.error.message.replace(`cannot read the items in ${HOME}/items.json: `, '');
};

it('an item file that is cut or empty is called damaged; a whole one with a wrong field names that field', async () => {
  const whole = JSON.stringify({ nextId: 26, items: [] });

  for (const text of [whole.slice(0, -3), '', 'x']) expect(await reasonFor(text)).toBe('the file is damaged or cut');
  expect(await reasonFor('{"nextId": "26", "items": []}')).toBe('nextId must be a whole number');
  expect(await reasonFor(whole)).toBeUndefined();
});
