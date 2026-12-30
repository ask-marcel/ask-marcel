import { expect, it } from 'bun:test';
import path from 'node:path';
import { pluginFilesIn } from './skill-text.ts';

const SKILL = path.join(import.meta.dir, '..', '..', '..', '..', 'skills', 'ask-marcel');

it('the package takes each page of the real skill text: a page on plugins must be on its list, else the build stops', () => {
  expect(pluginFilesIn(SKILL)).toEqual([]);
});
