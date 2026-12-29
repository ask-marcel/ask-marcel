import { afterAll, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { backupFor } from './backup.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-locks-')).replaceAll(path.sep, '/');
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

// On a real disk: process 8 is another start of Ask Marcel that works on one of the files.
it.each(['items', 'people', 'words', 'new-places', 'write-plan'])('a restore waits while another start has the lock of "%s"', async (name) => {
  const work = `${root}/${name}`;
  const processes = createProcessesFake({}, { running: [7, 8] });
  const place = {
    workspace: work,
    home: `${work}/.marcel`,
    store: `${work}/.marcel/store`,
    logger: createLoggerFake(),
    processes,
    pid: 7,
    program: '1.2.0',
    computerZone: 'UTC',
    environment: {},
  };
  const [profile, lock] = [`${place.home}/memory/profile.md`, `${place.home}/${name}.lock`];
  mkdirSync(`${place.home}/memory`, { recursive: true });
  await Bun.write(profile, 'one');
  const made = await backupFor(place).make({ cloudOk: false });
  await Bun.write(profile, 'two');
  await Bun.write(lock, JSON.stringify({ pid: 8, at: new Date().toISOString() }));

  const restored = backupFor(place).restore({ zip: made.ok && made.value.made ? made.value.file : '', apply: true, cloudOk: false });
  await Bun.sleep(700);
  expect(await Bun.file(profile).text()).toBe('two');
  rmSync(lock);
  expect(await restored).toMatchObject({ ok: true, value: { applied: true } });
  expect(await Bun.file(profile).text()).toBe('one');
});
