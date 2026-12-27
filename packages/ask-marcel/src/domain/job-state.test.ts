import { expect, it } from 'bun:test';
import { parseJobState } from './job-state.ts';

it('a damaged state of the job names no work folder that is not one', () => {
  expect(parseJobState('{"folders": ["C:/work", 5, null], "command": "x", "isHeld": "yes"}')).toEqual({ folders: ['C:/work'], command: [], isHeld: false });
  expect(parseJobState('')).toEqual({ folders: [], command: [], isHeld: false });
});
