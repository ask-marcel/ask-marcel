import { expect, it } from 'bun:test';
import { USAGE } from './options.ts';

it('the usage list of the program names backup and the way back, in the form of the other lines', () => {
  expect(USAGE).toContain('\n       ask-marcel backup [--to <folder>] [--cloud-ok]');
  expect(USAGE).toContain('\n         (the way back: backup restore <zip> [--apply] [--cloud-ok])');
  expect(USAGE.match(/Usage:/g)).toHaveLength(1);
});
