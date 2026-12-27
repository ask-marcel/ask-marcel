import { describe, expect, it } from 'bun:test';
import type { Release } from '../domain/release-name.ts';
import { createToolsFake } from '../test-helpers/tools-fake.ts';
import { createPaths } from './paths.ts';

const answerWith = async (notice: string | null, isDue: boolean): Promise<{ readonly update: unknown; readonly starts: number }> => {
  const starts: true[] = [];
  const start = (): void => {
    starts.push(true);
  };
  const updates = { look: async () => ({ notice: notice as Release | null, isDue }), start };
  const paths = await createPaths({ tools: createToolsFake([]), version: '0.1.0', updates })();
  return { update: paths.ok && 'update' in paths.value ? paths.value.update : 'not there', starts: starts.length };
};

describe('paths, the first command of each run and each question', () => {
  it('starts the check when it is due, and gives the version that the owner did not hear about', async () => {
    expect(await answerWith(null, true)).toEqual({ update: 'not there', starts: 1 });
    expect(await answerWith('test-3', false)).toEqual({ update: 'test-3', starts: 0 });
    expect(await answerWith('test-3', true)).toEqual({ update: 'test-3', starts: 1 });
    expect(await answerWith(null, false)).toEqual({ update: 'not there', starts: 0 });
  });
});
