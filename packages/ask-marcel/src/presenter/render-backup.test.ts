import { expect, it } from 'bun:test';
import { renderBackup } from './render-backup.ts';

it('a backup prints one JSON document', () => {
  const summary = { made: true, file: 'C:/work/backups/ask-marcel-backup-2026-12-08-0815.zip' };

  expect(JSON.parse(renderBackup(summary))).toEqual(summary);
});
