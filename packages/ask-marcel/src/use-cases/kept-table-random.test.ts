import { describe, expect, it } from 'bun:test';
import type { RowBook } from '../domain/row-book.ts';
import type { FilesFake, FilesFakeSeed } from '../test-helpers/files-fake.ts';
import { add, bookOn, fillAll, FILE, ownIn, run, saved, STATE } from '../test-helpers/table-world.ts';
import { createFilesFake } from '../test-helpers/files-fake.ts';

// Many random lives of one table: the program writes, with a stop at a random place, and the owner changes what they want.
// A word of the program starts with P, one of the owner with O. Each life has its number, so a wrong one can be played again.

const LIVES = 300;
const STEPS = 12;
const COLUMNS = ['Name', 'Addresses', 'Company', 'Role', 'Title', 'Manager', 'About', 'Source', 'Sure'];
const STOPS: ReadonlyArray<FilesFakeSeed> = [{}, {}, {}, { failWriteAfter: { [STATE]: 0 } }, { failWriteAfter: { [FILE]: 0 } }, { failWriteAfter: { [STATE]: 1 } }];

type Dice = { readonly below: (count: number) => number; readonly word: (letter: string) => string };

// A small generator of numbers that look random (Lehmer), the same for the same life.
const diceOf = (life: number): Dice => {
  const state = { at: life, words: 0 };
  const below = (count: number): number => {
    state.at = (state.at * 48_271) % 2_147_483_647;
    return state.at % count;
  };
  const word = (letter: string): string => {
    state.words += 1;
    return `${letter}${state.words}`;
  };
  return { below, word };
};

const byProgram = (book: RowBook, dice: Dice): RowBook => {
  const column = COLUMNS[2 + dice.below(7)] ?? '';
  const drop = dice.below(4) === 0 ? dice.below(book.rows.length + 1) : -1;
  const less = { ...book, rows: book.rows.filter((_, at) => at !== drop) };
  const filled = dice.below(2) === 0 ? fillAll(less, { [column]: dice.below(3) === 0 ? '' : dice.word('P') }) : less;
  return dice.below(2) === 0 ? add(filled, { Name: dice.word('P'), Addresses: `${dice.word('P')}@contoso.example` }) : filled;
};

// One change of the owner. Rows are the lines that start with a number, below the names of the columns.
const byOwner = (text: string, dice: Dice): string => {
  const lines = text.split('\n');
  const rows = lines
    .keys()
    .filter((at) => /^\| +\d+ /.test(lines[at] ?? ''))
    .toArray();
  const at = rows[dice.below(Math.max(1, rows.length))] ?? 0;
  const spaces = ' '.repeat(dice.below(4));
  const withCell = (cell: string): string =>
    (lines[at] ?? '')
      .split('|')
      .with(2 + dice.below(9), cell)
      .join('|');
  const changes: ReadonlyArray<() => ReadonlyArray<string>> = [
    () => lines.with(at, withCell(`${spaces}${dice.word('O')}  x${spaces}`)),
    () => lines.with(at, withCell(spaces)),
    () => lines.toSpliced(at, 1),
    () => lines.toSpliced(at, 0, `| | ${dice.word('O')} | ${dice.word('O')}@fabrikam.example |${' |'.repeat(7)}`),
    () => [...lines.toSpliced(at, 1).slice(0, rows[0]), lines[at] ?? '', ...lines.toSpliced(at, 1).slice(rows[0])],
    () => [`${spaces}${dice.word('O')} above`, ...lines],
    () => [...lines, '', `${dice.word('O')}  below${spaces}`],
  ];
  return rows.length === 0 ? text : (changes[dice.below(changes.length)]?.() ?? lines).join('\n');
};

const textOn = async (files: FilesFake): Promise<string> => {
  const text = await files.readText(FILE);
  return text.ok ? text.value : '';
};
// The words of the owner with the spaces around them, and all that is outside the table.
const ownersIn = (text: string): ReadonlyArray<string> => text.match(/(?:\| *)?O\d+(?:@[a-z.]+)?(?: {2}x *\|)?/g) ?? [];
const inOrder = (words: ReadonlyArray<string>): ReadonlyArray<string> => words.toSorted((one, other) => one.localeCompare(other));
const outsideOf = (text: string): string =>
  text
    .split('\n')
    .filter((line) => !line.startsWith('|'))
    .join('\n');

describe('random changes of the owner, and stops of the program at random places', () => {
  it('never cost a word of the owner, and no word of the program becomes the owner’s', async () => {
    const seen = { stops: 0, owner: 0 };
    for (let life = 1; life <= LIVES; life += 1) {
      const dice = diceOf(life);
      let files = createFilesFake();
      // Each address that the file ever showed: only such a person can be taken out by the owner.
      const shown = new Set<string>();
      for (let step = 0; step < STEPS; step += 1) {
        files = await saved(files, undefined, STOPS[dice.below(STOPS.length)]);
        const before = await textOn(files);
        const done = await run(files, (book) => byProgram(book, dice));
        const after = await textOn(files);
        const addresses = after.toLowerCase().match(/[a-z]\d+@[a-z.]+/g) ?? [];
        for (const address of addresses) shown.add(address);
        seen.stops += done.ok ? 0 : 1;
        seen.owner += ownersIn(before).length;

        expect({ life, cause: done.ok ? '' : done.error.cause }).toEqual({ life, cause: done.ok ? '' : 'write-failed' });
        expect({ life, words: inOrder(ownersIn(after)) }).toEqual({ life, words: inOrder(ownersIn(before)) });
        if (before !== '') expect({ life, outside: outsideOf(after) }).toEqual({ life, outside: outsideOf(before) });

        files = await saved(files, (text) => (dice.below(3) === 0 ? text : byOwner(byOwner(text, dice), dice)));
        const { rows, gone } = await bookOn(await saved(files));
        const wrong = rows.flatMap((row) => ownIn(row).filter((column) => /^P\d/.test(row.cells[column] ?? '')));
        expect({ life, step, wrong }).toEqual({ life, step, wrong: [] });
        expect({ life, step, never: gone.filter((key) => key.includes('@') && !shown.has(key)) }).toEqual({ life, step, never: [] });
        // Each row that was there after a whole write, and is not there now, was taken out by the owner.
        const there = new Set(rows.map(({ nr }) => nr));
        const out = done.ok ? done.value.book.rows.filter(({ nr }) => !there.has(nr)).flatMap(({ keys }) => keys) : [];
        expect({ life, step, back: out.filter((key) => !gone.includes(key)) }).toEqual({ life, step, back: [] });
      }
    }
    // The lives are worth something only with many stops and many words.
    expect(seen.stops).toBeGreaterThan(500);
    expect(seen.owner).toBeGreaterThan(5000);
  });
});
