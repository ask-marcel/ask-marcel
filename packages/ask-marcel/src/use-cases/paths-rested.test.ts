import { expect, it } from 'bun:test';
import { createPaths } from './paths.ts';
import { createToolsFake } from '../test-helpers/tools-fake.ts';

it('paths notes the use, and says when the background update switched itself off', async () => {
  const steps: string[] = [];
  const noteUse = async (): Promise<void> => {
    steps.push('use');
  };
  const correctJob = async (): Promise<void> => {
    steps.push('job');
  };
  const base = { tools: createToolsFake([]), version: '1.4.0', noteUse, correctJob };
  const told = await createPaths({ ...base, rested: async () => 'it rested' })();
  const quiet = await createPaths({ ...base, rested: async () => {} })();

  expect(told).toMatchObject({ ok: true, value: { background: 'it rested' } });
  expect(quiet.ok && quiet.value).not.toHaveProperty('background');
  expect(steps).toEqual(['job', 'use', 'job', 'use']);
});
