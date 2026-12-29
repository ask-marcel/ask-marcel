import { afterAll, expect, it } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createLoggerFake } from '../test-helpers/logger-fake.ts';
import { createProcessesFake } from '../test-helpers/processes-fake.ts';
import { backupFor, settleIn } from './backup.ts';

const root = mkdtempSync(path.join(tmpdir(), 'ask-marcel-settle-')).replaceAll(path.sep, '/');
afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

// On a real disk, with the locks of the other commands.
it('a backup comes back, waits for each command that changes the same files, and a restore that was stopped goes back first', async () => {
  const [work, logger, processes] = [`${root}/work`, createLoggerFake(), createProcessesFake({}, { running: [7, 8] })];
  const place = { workspace: work, home: `${work}/.marcel`, store: `${work}/.marcel/store`, logger, processes, pid: 7, program: '1.2.0', computerZone: 'UTC', environment: {} };
  const [profile, decisions] = [`${place.home}/memory/profile.md`, `${place.home}/memory/decisions.md`];
  mkdirSync(`${place.home}/memory`, { recursive: true });
  await Bun.write(profile, 'one');
  const made = await backupFor(place).make({ cloudOk: false });
  await Bun.write(profile, 'two');
  await Bun.write(decisions, 'new');
  const zip = made.ok && made.value.made ? made.value.file : '';

  expect(await backupFor(place).restore({ zip, apply: true, cloudOk: false })).toMatchObject({ ok: true, value: { applied: true, memoryOnlyHere: ['memory/decisions.md'] } });
  expect(await Bun.file(profile).text()).toBe('one');
  expect(await Bun.file(decisions).exists()).toBe(false);

  const base = 'archive/restore-1';
  await Bun.write(`${place.home}/${base}/old/items.json`, 'old');
  await Bun.write(`${place.home}/restore-pending.json`, JSON.stringify({ base, swaps: [{ path: 'items.json', was: true, comes: true }] }));
  expect(await settleIn(place)).toEqual({ ok: true, value: true });
  expect(await Bun.file(`${place.home}/items.json`).text()).toBe('old');
  expect(await settleIn(place)).toEqual({ ok: true, value: true });
});
