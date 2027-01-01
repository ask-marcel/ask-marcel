import { expect, it } from 'bun:test';
import { HOME, WORK } from '../test-helpers/backup-world.ts';
import { restore, restoreWorld } from '../test-helpers/restore-world.ts';

it('a restore that stops before its first change leaves no new zip: each new try would leave one more', async () => {
  const plan = `${WORK}/ask-marcel-plan-2026-12-07.md`;
  const { disk, deps } = restoreWorld({ texts: { [`${HOME}/items.json`]: '{"nextId": ' } });
  const { files } = deps;
  const readText: typeof files.readText = async (path) => (path === plan ? { ok: false, error: { kind: 'read-failed', path, message: 'busy' } } : files.readText(path));
  const before = new Map(disk.bytes);

  expect(await restore({ disk, deps: { ...deps, files: { ...files, readText } } })).toMatchObject({ cause: 'plan-unread' });
  expect(disk.bytes).toEqual(before);
});
