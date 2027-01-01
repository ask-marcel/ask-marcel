import { expect, it } from 'bun:test';
import { HOME, WORK } from '../test-helpers/backup-world.ts';
import { restoreWorld } from '../test-helpers/restore-world.ts';
import { itemsFaultAt, missingFaultAt } from './lost-items.ts';

const ITEMS = `${HOME}/items.json`;
const PLAN = `${WORK}/ask-marcel-plan-2026-12-07.md`;

it('with open work in the last plan, a folder in the place of the item file is still named as a folder, and not as a missing file', async () => {
  const { disk, deps } = restoreWorld();
  disk.bytes.delete(ITEMS);
  disk.put(PLAN, '# Plan\n\n## Waiting on others\n\n| Id | Who |\n|---|---|\n| #41 | Kim |\n');
  const places = { files: deps.files, home: HOME, workspace: WORK };
  expect(await missingFaultAt(places)).toMatchObject({ cause: 'items-missing' });

  disk.put(`${ITEMS}/a.txt`, 'x');
  expect(await missingFaultAt(places)).toBeUndefined();
  expect(await itemsFaultAt(places)).toBe(`${ITEMS} is a folder, and the open work must be a file: move this folder to another place`);
});
