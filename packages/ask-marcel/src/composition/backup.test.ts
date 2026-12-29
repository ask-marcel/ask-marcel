import { afterAll, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { backupFor } from './backup.ts';

const work = mkdtempSync(path.join(tmpdir(), 'ask-marcel-backup-')).replaceAll(path.sep, '/');
afterAll(() => {
  rmSync(work, { recursive: true, force: true });
});

it('a backup asks first in the folder that Windows names for OneDrive', async () => {
  const own = { logger: createLoggerFake(), processes: createProcessesFake(), pid: 7, program: '1.2.0', computerZone: 'UTC', environment: { OneDrive: work } };
  const { make } = backupFor({ workspace: work, home: `${work}/.marcel`, store: `${work}/.marcel/store`, ...own });
  mkdirSync(`${work}/.marcel/memory`, { recursive: true });
  await Bun.write(`${work}/.marcel/memory/profile.md`, 'x');

  expect(await make({ cloudOk: false })).toEqual({ ok: true, value: { made: false, ask: 'cloud', cloud: 'OneDrive', folder: `${work}/backups` } });
  expect(await make({ cloudOk: true })).toMatchObject({ ok: true, value: { made: true, memoryFiles: 1 } });
});
