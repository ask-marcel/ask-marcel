import { expect, it } from 'bun:test';
import { backupName, isBackupName } from './backup-name.ts';

it('the name of a backup has its day and time, and a number from the second one of a minute on', () => {
  const at = { day: '2026-12-08', time: '08:15' };

  expect([1, 2, 12].map((turn) => backupName(at, turn))).toEqual(['', '-2', '-12'].map((number) => `ask-marcel-backup-2026-12-08-0815${number}.zip`));
  expect([1, 2, 12].map((turn) => isBackupName(backupName(at, turn)))).toEqual([true, true, true]);
});

it.each(['my-ask-marcel-backup-2026-12-08-0815.zip', 'ask-marcel-backup-2026-12-08-0815.zip.part', 'ask-marcel-backup-2026-12-08.zip'])('%s is no backup', (name) => {
  expect(isBackupName(name)).toBe(false);
});
