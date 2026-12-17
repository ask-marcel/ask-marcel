import { describe, expect, it } from 'bun:test';
import { descendantsOf } from './process-tree.ts';

// The output of `ps -A -o pid=,ppid=`: the process id and the id of its parent.
const PS = ['    1     0', '  100     1', '  201   100', '  300   201', '  202   100', '  400     1', '  401   400', ''].join('\n');

describe('the processes that a program started', () => {
  it('gives the children and the grandchildren of the process, and no other process', () => {
    expect(descendantsOf(100, PS)).toEqual([201, 202, 300]);
    expect(descendantsOf(400, PS)).toEqual([401]);
    expect(descendantsOf(300, PS)).toEqual([]);
  });

  it('ignores a line that cannot be read, and a process that is its own parent', () => {
    expect(descendantsOf(100, ['PID PPID', '201 x', '1.5 100', '100 100', '202 100 more', '203 100'].join('\n'))).toEqual([203]);
    expect(descendantsOf(100, '')).toEqual([]);
  });

  it('a loop in the list ends', () => {
    expect(descendantsOf(100, ['201 100', '100 201'].join('\n'))).toEqual([201]);
  });
});
