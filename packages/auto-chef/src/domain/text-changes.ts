// The changed lines of a document: the body now against the body at the cursor. A reader gets each group of changed
// lines with 3 lines before and after it, and the last heading (`#`) above it, so that it knows where the change is.
// A line is `+ ` (new), `- ` (removed) or `  ` (the same, for the place).

type Op = { readonly mark: '+' | '-' | ' '; readonly line: string; readonly at: number };

export const CONTEXT_LINES = 3;
// Above this count of line pairs, the middle part is not compared line by line: each line of it is given as changed.
const MOST_PAIRS = 4_000_000;

const commonStart = (before: ReadonlyArray<string>, after: ReadonlyArray<string>): number => {
  const most = Math.min(before.length, after.length);
  const at = Array.from({ length: most }, (_, index) => index).find((index) => before[index] !== after[index]);
  return at ?? most;
};

// The longest common subsequence, as a table from the end (classic dynamic programming, on the middle part only).
const lcsTable = (before: ReadonlyArray<string>, after: ReadonlyArray<string>): ReadonlyArray<Uint32Array> => {
  const table = Array.from({ length: before.length + 1 }, () => new Uint32Array(after.length + 1));
  for (let row = before.length - 1; row >= 0; row -= 1)
    for (let column = after.length - 1; column >= 0; column -= 1) {
      const next = table[row + 1] as Uint32Array;
      (table[row] as Uint32Array)[column] = before[row] === after[column] ? (next[column + 1] ?? 0) + 1 : Math.max(next[column] ?? 0, (table[row] as Uint32Array)[column + 1] ?? 0);
    }
  return table;
};

// Too many pairs of lines for the table: each line of the middle is changed.
const allChanged = (before: ReadonlyArray<string>, after: ReadonlyArray<string>, offset: number): ReadonlyArray<Op> => [
  ...before.map((line) => ({ mark: '-' as const, line, at: offset })),
  ...after.map((line, index) => ({ mark: '+' as const, line, at: offset + index })),
];

type Walk = { readonly table: ReadonlyArray<Uint32Array>; readonly before: ReadonlyArray<string>; readonly after: ReadonlyArray<string> };

// The next step of the walk through the table: the same line, a new line or a removed line.
const stepOf = (walk: Walk, row: number, column: number): Op['mark'] => {
  const { table, before, after } = walk;
  if (column >= after.length) return '-';
  if (row < before.length && before[row] === after[column]) return ' ';
  return row === before.length || (table[row]?.[column + 1] ?? 0) >= (table[row + 1]?.[column] ?? 0) ? '+' : '-';
};

const middleOps = (before: ReadonlyArray<string>, after: ReadonlyArray<string>, offset: number): ReadonlyArray<Op> => {
  if (before.length * after.length > MOST_PAIRS) return allChanged(before, after, offset);
  const walk = { table: lcsTable(before, after), before, after };
  const ops: Op[] = [];
  let [row, column] = [0, 0];
  while (row < before.length || column < after.length) {
    const mark = stepOf(walk, row, column);
    ops.push({ mark, line: (mark === '-' ? before[row] : after[column]) ?? '', at: offset + column });
    if (mark !== '+') row += 1;
    if (mark !== '-') column += 1;
  }
  return ops;
};

const opsOf = (before: ReadonlyArray<string>, after: ReadonlyArray<string>): ReadonlyArray<Op> => {
  const start = commonStart(before, after);
  const end = commonStart(before.slice(start).toReversed(), after.slice(start).toReversed());
  const same = (lines: ReadonlyArray<string>, from: number): ReadonlyArray<Op> => lines.map((line, index) => ({ mark: ' ' as const, line, at: from + index }));
  return [
    ...same(after.slice(0, start), 0),
    ...middleOps(before.slice(start, before.length - end), after.slice(start, after.length - end), start),
    ...same(after.slice(after.length - end), after.length - end),
  ];
};

// The last heading of the body now at or above a line.
const headingAbove = (after: ReadonlyArray<string>, at: number): string => after.slice(0, at + 1).findLast((line) => line.startsWith('#')) ?? '(start of the document)';

// The indexes of the ops to show: each changed op, and the same ops near one.
const shownOf = (ops: ReadonlyArray<Op>): ReadonlyArray<number> => {
  const changed = ops.flatMap((op, index) => (op.mark === ' ' ? [] : index));
  return ops.flatMap((_, index) => (changed.some((at) => Math.abs(at - index) <= CONTEXT_LINES) ? index : []));
};

// The groups of shown ops: a gap in the indexes starts a new group.
const groupsOf = (shown: ReadonlyArray<number>): ReadonlyArray<ReadonlyArray<number>> =>
  shown.reduce<ReadonlyArray<ReadonlyArray<number>>>((groups, index) => {
    const last = groups.at(-1);
    return last !== undefined && last.at(-1) === index - 1 ? [...groups.slice(0, -1), [...last, index]] : [...groups, [index]];
  }, []);

export type TextChanges = { readonly same: boolean; readonly text: string };

// Two bodies with the same lines (spaces at the end of a line do not count) are the same text: a re-save.
export const textChanges = (before: string, after: string): TextChanges => {
  const [old, now] = [before, after].map((text) => text.split('\n').map((line) => line.trimEnd()));
  const ops = opsOf(old ?? [], now ?? []);
  if (ops.every((op) => op.mark === ' ')) return { same: true, text: '' };
  const blocks = groupsOf(shownOf(ops)).map((group) => {
    const first = ops[group[0] ?? 0];
    return [`@@ ${headingAbove(now ?? [], first.at)}`, ...group.map((index) => `${ops[index]?.mark ?? ' '} ${ops[index]?.line ?? ''}`.trimEnd())].join('\n');
  });
  return { same: false, text: blocks.join('\n\n') };
};
