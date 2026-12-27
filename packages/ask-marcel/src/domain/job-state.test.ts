import { expect, it } from 'bun:test';
import { hasFolder, NO_JOB, parseJobState } from './job-state.ts';

it('a damaged state of the job names no work folder that is not one', () => {
  expect(parseJobState('{"folders": ["C:/work", 5, null], "command": "x", "isHeld": "yes"}')).toEqual({ folders: ['C:/work'], command: [], isHeld: false });
  expect(parseJobState('')).toEqual({ folders: [], command: [], isHeld: false });
});

const has = (one: string, other: string): boolean => hasFolder({ ...NO_JOB, folders: [one] }, other);
it('the case counts in a path of Mac and Linux, and not in one of Windows, also on a server', () => {
  expect([has('C:/Work', 'c:/work'), has('//North/Share', '//north/share')]).toEqual([true, true]);
  expect([has('/home/Ada', '/home/ada'), has('C:/work', 'C:/works')]).toEqual([false, false]);
});
