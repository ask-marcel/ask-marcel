import { describe, expect, it } from 'bun:test';
import { addedTasksIn, changedTasksIn, isOpenTask, taskListOf } from './todo-rewrite.ts';

const fileOf = (...rows: ReadonlyArray<Readonly<Record<string, unknown>>>): string => rows.map((row) => `${JSON.stringify(row)}\n`).join('');
const row = (key: string, kind: string, what: unknown = [], source = 'todo'): Readonly<Record<string, unknown>> => ({ source_kind: source, key, kind, what });

describe('the tasks that a change file names', () => {
  const file = fileOf(
    row('new', 'added'),
    row('changed', 'updated', ['due']),
    row('moved', 'moved'),
    row('moved-and-changed', 'moved', ['due']),
    row('card', 'added', [], 'planner')
  );

  it('as changed: each task but one that only moved, and no item of another source', () => {
    expect(changedTasksIn(file)).toEqual(['new', 'changed', 'moved-and-changed']);
  });

  it('as new: only the added ones, and no item of another source', () => {
    expect(addedTasksIn(file)).toEqual(['new']);
  });

  it('none in a file that was cut in its first line', () => {
    expect([changedTasksIn('{"source_kind":"todo","ke'), addedTasksIn('{"source_kind":"todo","ke')]).toEqual([[], []]);
  });
});

describe('the list of a task note', () => {
  it('is the folder below the one of To Do', () => {
    expect(taskListOf('To Do/Garden/undated/Buy seeds.md')).toBe('Garden');
    expect(taskListOf('To Do')).toBe('');
  });
});

const noteOf = (...lines: ReadonlyArray<string>): string => ['---', ...lines, '---', '', '# Buy seeds', ''].join('\n');

describe('an open task', () => {
  it.each([
    ['notStarted', noteOf('status: notStarted')],
    ['a status that only starts like the closed one', noteOf('status: completedLater')],
    ['no status', noteOf('list: Garden')],
    ['another field that ends in the same words', noteOf('last_status: completed')],
    ['the words in its text, and not in its front matter', `${noteOf('status: inProgress')}\nstatus: completed\n`],
    ['no front matter', 'status: completed\n'],
  ])('has %s', (_, note) => {
    expect(isOpenTask(note)).toBe(true);
  });

  it.each([
    ['as it is', noteOf('status: completed')],
    ['in quotes', noteOf('status: "completed"')],
    ['after a title that holds three dashes', noteOf('title: a ---', '--- b: c', 'status: completed')],
    ['after a title that ends with three dashes', noteOf('title: a ---', 'status: completed')],
    ['after a line that starts with three dashes', noteOf('--- b: c', 'status: completed')],
  ])('is not one with the status completed: %s', (_, note) => {
    expect(isOpenTask(note)).toBe(false);
  });
});
