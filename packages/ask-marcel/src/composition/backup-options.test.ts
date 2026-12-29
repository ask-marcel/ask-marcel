import path from 'node:path';
import { describe, expect, it } from 'bun:test';
import { oneDrivesOf } from './backup.ts';
import { BACKUP_USAGE } from './backup-options.ts';
import { exitCodeOfBackup } from './exit-code.ts';
import { parseOptions } from './options.ts';

const CWD = path.resolve('/work/marcel');
const read = (...argv: ReadonlyArray<string>): unknown => {
  const parsed = parseOptions(argv, CWD);
  return parsed.ok ? parsed.value : parsed.error.message.split('\n', 1)[0];
};
const full = (...names: ReadonlyArray<string>): string => path.resolve(CWD, ...names).replaceAll(path.sep, '/');

describe('the command line of a backup', () => {
  it('takes the work folder, and another folder for the zip as a full path', () => {
    expect(read('backup')).toEqual({ command: 'backup', workspace: CWD, home: `${CWD}/.marcel`, store: `${CWD}/.marcel/store`, order: { kind: 'make', cloudOk: false } });
    expect(read('backup', '--to', '../stick', '--cloud-ok')).toMatchObject({ order: { kind: 'make', to: full('..', 'stick'), cloudOk: true } });
    expect(read('backup', '--to=stick', '--workspace', '/other')).toMatchObject({ workspace: '/other', order: { to: full('stick') } });
  });

  it('refuses each word that it does not know, and a folder that is not there in the line', () => {
    expect(read('backup', '--too', 'x')).toBe('backup does not know "--too"');
    expect(read('backup', 'now')).toBe('backup does not know "now"');
    expect(read('backup', '--to')).toBe('backup: --to needs a value');
    expect(read('backup', '--to', '--cloud-ok')).toBe('backup: --to needs a value');
  });

  it('prints its own help with a refusal', () => {
    const refused = parseOptions(['backup', '--too', 'x'], CWD);

    expect(refused.ok ? '' : refused.error.message).toEndWith(BACKUP_USAGE);
    expect(BACKUP_USAGE).toContain('ask-marcel backup [--to <folder>] [--cloud-ok]');
    expect(BACKUP_USAGE).toContain('ask-marcel backup restore <zip> [--apply] [--cloud-ok]');
  });

  it('takes the zip to put back, and changes nothing with no --apply', () => {
    expect(read('backup', 'restore', 'a.zip')).toMatchObject({ order: { kind: 'restore', zip: full('a.zip'), apply: false, cloudOk: false } });
    expect(read('backup', 'restore', 'a.zip', '--apply', '--cloud-ok', '--workspace', '/other')).toMatchObject({
      workspace: '/other',
      order: { kind: 'restore', zip: full('a.zip'), apply: true, cloudOk: true },
    });
  });

  it('refuses a restore with no zip, with two, and with a flag of the other command', () => {
    expect(read('backup', 'restore')).toBe('backup restore needs the path of a backup, a zip');
    expect(read('backup', 'restore', '--apply')).toBe('backup restore needs the path of a backup, a zip');
    expect(read('backup', 'restore', 'a.zip', 'b.zip')).toBe('backup restore does not know "b.zip"');
    expect(read('backup', 'restore', 'a.zip', '--to', 'x')).toBe('backup restore does not know "--to"');
    expect(read('backup', '--apply')).toBe('backup does not know "--apply"');
  });
});

describe('a backup', () => {
  it('knows each folder that Windows names for OneDrive', () => {
    expect(oneDrivesOf({ OneDrive: 'C:/a', OneDriveCommercial: 'C:/b', Path: 'x' })).toEqual(['C:/a', 'C:/b']);
  });

  it('ends with another code while it waits for the yes of the owner', () => {
    expect([exitCodeOfBackup({ made: true }), exitCodeOfBackup({ made: false, ask: 'cloud' })]).toEqual([0, 3]);
  });
});
