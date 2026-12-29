import { afterAll, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { isSameFile } from './same-file.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-same-file-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

it('two ways to one file are the same, also through a link of a folder, and a file that is not there is none', () => {
  const [folder, link] = [path.join(root, 'versions'), path.join(root, 'link')];
  mkdirSync(folder);
  // A junction: Windows makes it with no admin rights.
  symlinkSync(folder, link, 'junction');
  for (const name of ['one', 'two']) writeFileSync(path.join(folder, name), name);

  expect(isSameFile(path.join(link, 'one'), path.join(folder, '..', 'versions', 'one'))).toBe(true);
  expect(isSameFile(path.join(link, 'one'), path.join(folder, 'two'))).toBe(false);
  expect(isSameFile(path.join(folder, 'none'), path.join(folder, 'none'))).toBe(false);
});
