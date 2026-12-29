import { describe, expect, it } from 'bun:test';
import { keyLineOf } from './key-line.ts';

// Each invented key is put together here, so that no file of the repository looks as if it holds a real one.
const long = (length: number): string => 'aB3dE5gH'.repeat(length).slice(0, length);

describe('the edges of a line that looks like a key or a password', () => {
  it.each([
    ['a password in bold in a table', '| Password | **Sunflower7!** |'],
    ['a password that starts with points', 'Password: ..sunflower'],
    ['a token of a command at the start of a long line', `run: a --token ${long(16)} ${'and more words '.repeat(40)}`],
  ])('is %s', (_name, line) => {
    expect(keyLineOf(line)).toBe(1);
  });

  it.each(['run: a --tokens 4000', `the id x8Q~${long(34)}`])('is not "%s"', (line) => {
    expect(keyLineOf(line)).toBeUndefined();
  });
});
