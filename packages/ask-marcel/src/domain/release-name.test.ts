import { describe, expect, it } from 'bun:test';
import type { Release } from './release-name.ts';
import { isNewer, isTest, releaseOf } from './release-name.ts';

const named = (name: string): Release => {
  const release = releaseOf(name);
  if (release === undefined) throw new Error(`not a release: ${name}`);
  return release;
};

describe('which version of Ask Marcel is newer', () => {
  it('a test version is before each normal version, and the numbers count as numbers', () => {
    const inOrder = ['test-1', 'test-2', 'test-10', '0.0.0', '0.1.0', '0.1.1', '0.1.10', '0.2.0', '0.10.0', '1.0.0', '10.0.0'].map((name) => named(name));

    for (const [at, older] of inOrder.entries()) {
      expect(isNewer(older, older)).toBe(false);
      const after = inOrder.slice(at + 1);
      for (const newer of after) {
        expect([older, newer, isNewer(newer, older), isNewer(older, newer)]).toEqual([older, newer, true, false]);
      }
    }
  });

  it('only a test version is a test', () => {
    expect([isTest(named('test-2')), isTest(named('0.1.0'))]).toEqual([true, false]);
  });

  it('every other text is no version: no address and no order can come in with it', () => {
    const tests = ['', 'test-0', 'test-01', 'test-', 'test-2 ', ' test-2', 'test-2\n', 'test-10000', 'Test-2', 'xtest-2', '../test-2'];
    const numbers = ['v0.1.0', '0.1', '0.1.0.0', '00.1.0', '0.01.0', '0.1.01', '10000.0.0', '0.10000.0', '0.0.10000', '0.1.0-rc1', '0.1.0\n'];

    const others = [...tests, ...numbers, 2, null, undefined, ['test-2'], {}];
    for (const other of others) expect([other, releaseOf(other)]).toEqual([other, undefined]);
  });
});
