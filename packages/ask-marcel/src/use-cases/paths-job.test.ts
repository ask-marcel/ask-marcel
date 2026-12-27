import { expect, it } from 'bun:test';
import { createToolsFake } from '../test-helpers/tools-fake.ts';
import { createPaths } from './paths.ts';

it('paths, the first command after an update of Ask Marcel, corrects the job of the background update', async () => {
  const calls: string[] = [];
  const correctJob = async (): Promise<void> => {
    calls.push('correct');
  };
  const paths = await createPaths({ tools: createToolsFake([]), version: '0.1.0', correctJob })();
  expect([paths.ok, calls]).toEqual([true, ['correct']]);
});
