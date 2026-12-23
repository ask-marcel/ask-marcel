import { describe, expect, it } from 'bun:test';
import { lineDiff } from '../src/domain/learn-diff.ts';

// Here and not beside the module: a time limit in the mutation run fails on a busy machine, and counts as a caught fault.
describe('a mail with very many marks that do not close', () => {
  // The time grew with the square of the length before: 7 seconds for 32,000 signs. It is far below 0.1 second now.
  it.each(['**a ', ' _a', ' *a', '[a', '<https://a ', '# ', '1. '])('is compared in a moment: %s', (mark) => {
    const line = `x${mark.repeat(40_000 / mark.length)}`;
    const start = performance.now();

    expect(lineDiff(line, `${line} end`, 'Owner Name').added).toHaveLength(1);
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
