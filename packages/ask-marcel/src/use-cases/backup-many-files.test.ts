import { expect, it } from 'bun:test';
import { backupWorld, HOME, WORK } from '../test-helpers/backup-world.ts';
import { createBackup } from './backup.ts';

const MOST_IN_ZIP = 65_535;

it('a backup with more files than a zip can hold stops with its reason, and leaves no file', async () => {
  const texts = Object.fromEntries(Array.from({ length: MOST_IN_ZIP }, (_, at) => [`${HOME}/memory/n${at}.md`, 'x']));
  const world = backupWorld({ texts });
  const made = await createBackup(world.deps)({ cloudOk: false });
  const why = expect.stringMatching(/^the zip cannot hold \d+ files with no ZIP64\. No backup was made/);

  expect(made).toMatchObject({ ok: false, error: { step: 'backup', cause: 'too-large', message: why } });
  expect(
    world.disk.bytes
      .keys()
      .filter((path) => path.startsWith(`${WORK}/backups/`))
      .toArray()
  ).toEqual([]);
});
