import { describe, expect, it } from 'bun:test';
import { createFilesFake } from '../test-helpers/files-fake.ts';
import { overLimitIn } from './memory-sizes.ts';

const KB = 1024;
const MEMORY = '/work/.marcel/memory';
const PLUGINS = '/work/.marcel/plugins';

const tableOf = (rows: number, cell = 'x'): string => ['# Title', '', '| A |', '|---|', ...Array.from({ length: rows }, () => `| ${cell} |`), '', 'A note.'].join('\n');
const overIn = async (texts: Readonly<Record<string, string>>): Promise<unknown> => overLimitIn(createFilesFake({ texts }), MEMORY, PLUGINS);

describe('the limits of the people and the words of the company', () => {
  it('150 people and 200 words are at the limit', async () => {
    expect(await overIn({ [`${MEMORY}/people.md`]: tableOf(150), [`${MEMORY}/glossary.md`]: tableOf(200) })).toEqual([]);
  });

  it('one more is over it', async () => {
    expect(await overIn({ [`${MEMORY}/people.md`]: tableOf(151), [`${MEMORY}/glossary.md`]: tableOf(201) })).toEqual([
      { file: 'people.md', size: 151, limit: 150, unit: 'rows' },
      { file: 'glossary.md', size: 201, limit: 200, unit: 'rows' },
    ]);
  });

  it('a few long rows are over it too, by the bytes', async () => {
    const [people, glossary] = [tableOf(1, 'x'.repeat(24 * KB)), tableOf(1, 'x'.repeat(16 * KB))];

    expect(await overIn({ [`${MEMORY}/people.md`]: people, [`${MEMORY}/glossary.md`]: glossary })).toEqual([
      { file: 'people.md', size: people.length, limit: 24 * KB, unit: 'bytes' },
      { file: 'glossary.md', size: glossary.length, limit: 16 * KB, unit: 'bytes' },
    ]);
  });

  it('a file that is not there, or has no table, is not over it', async () => {
    expect(await overIn({ [`${MEMORY}/people.md`]: '# People\n' })).toEqual([]);
  });
});
