import { afterAll, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createOfficeStore } from './store-office.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-store-list-'));

afterAll(() => rmSync(root, { recursive: true, force: true }));

const kindOf = async (folder: string): Promise<string> => {
  const listed = await createOfficeStore().listFiles(folder);
  return listed.ok ? 'listed' : listed.error.kind;
};

describe('a store folder that cannot be listed', () => {
  it('is not found when the folder is not there', async () => {
    expect(await kindOf(path.join(root, 'absent'))).toBe('not-found');
  });

  it('is a failed read for each other cause, for example a path that is no folder', async () => {
    const file = path.join(root, 'runs');
    writeFileSync(file, 'text');

    expect(await kindOf(file)).toBe('read-failed');
  });
});
