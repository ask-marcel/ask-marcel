import { describe, expect, it } from 'bun:test';
import type { BackupFile } from './backup-file.ts';
import { backupZipOf, readBackup, textIn } from './backup-file.ts';
import { FOREIGN_ZIP } from './zip-read.ts';
import type { ZipFile } from './zip-write.ts';
import { zipOf } from './zip-write.ts';

const AT = new Date('2026-12-08T07:15:00Z');
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const BOOK = '{"nextId":1,"items":[]}\n';
const FILES: ReadonlyArray<BackupFile> = [
  { path: 'items.json', data: bytes(BOOK) },
  { path: 'memory/profile.md', data: bytes('Time zone: Europe/Paris\r\n') },
  { path: 'ask-marcel-plan-2026-12-07.md', data: bytes('## Your notes\ncall Kim\n') },
];
const LEFT = [{ path: 'memory/wifi.md', why: 'key', line: 3 }] as const;
const zipWith = (files: ReadonlyArray<BackupFile>): Uint8Array => {
  const zip = backupZipOf({ files, leftOut: LEFT, program: '1.2.0', at: AT });
  if (!zip.ok) throw new Error(zip.error);
  return zip.value;
};
const errorOf = (zip: Uint8Array): string => {
  const read = readBackup(zip);
  return read.ok ? 'taken' : read.error;
};

// A zip of the right form whose list and files a stranger wrote.
const listOf = (files: ReadonlyArray<BackupFile>): object => ({
  version: 1,
  program: '1.2.0',
  at: AT.toISOString(),
  files: files.map(({ path, data }) => ({ path, size: data.length, sha256: new Bun.CryptoHasher('sha256').update(data).digest('hex') })),
  leftOut: [],
});
const forgedZip = (list: unknown, files: ReadonlyArray<BackupFile>): Uint8Array => {
  const first: ZipFile = { name: 'backup.json', data: bytes(JSON.stringify(list)) };
  const zip = zipOf([first, ...files.map(({ path, data }) => ({ name: path, data }))], AT);
  if (!zip.ok) throw new Error(zip.error);
  return zip.value;
};

const refusalOf = (list: unknown, files: ReadonlyArray<BackupFile> = FILES): string => errorOf(forgedZip(list, files));
const LIST = listOf(FILES);
const refusalOfPaths = (paths: ReadonlyArray<string>): string => {
  const files = paths.map((path) => ({ path, data: bytes('{}') }));
  return refusalOf(listOf(files), files);
};

const programOf = (program: unknown): string => {
  const read = readBackup(forgedZip({ ...LIST, program }, FILES));
  return read.ok ? read.value.program : read.error;
};

describe('a backup file', () => {
  it('gives the version that made it, and only when it is one', () => {
    expect(['12.34.56', 'x1.2.0', '1.2.0x', 7].map((program) => programOf(program))).toEqual(['12.34.56', 'unknown', 'unknown', 'unknown']);
  });

  it('takes the record of a table only with its table, and the record of two persons alone', () => {
    const refusals = [['people-state.json'], ['memory/people.md', 'glossary-state.json']].map((paths) => refusalOfPaths(paths));
    const reason = 'the zip holds what the program remembers of a table, and not the table';

    expect(refusals).toEqual([reason, reason]);
    expect(refusalOfPaths(['memory/people.md', 'people-state.json', 'people-apart.json'])).toBe('taken');
    expect(refusalOfPaths(['people-apart.json'])).toBe('taken');
  });

  it('is refused when its list has another name or size for the same bytes, an older form, or no list first', () => {
    const [first, ...others] = FILES.map(({ path, data }) => ({ path, size: data.length, sha256: new Bun.CryptoHasher('sha256').update(data).digest('hex') }));
    const reason = 'the files in the zip are not the ones of its list';
    const empty = zipOf([], AT);
    const misnamed = zipOf([{ name: 'other.json', data: bytes(JSON.stringify(LIST)) }, ...FILES.map(({ path, data }) => ({ name: path, data }))], AT);

    expect(refusalOf({ ...LIST, files: [{ ...first, path: 'memory/a.md' }, ...others] })).toBe(reason);
    expect(refusalOf({ ...LIST, files: [{ ...first, size: 1 }, ...others] })).toBe(reason);
    expect(refusalOf({ ...LIST, version: 0 })).toBe(FOREIGN_ZIP);
    expect(errorOf(empty.ok ? empty.value : bytes('x'))).toBe(FOREIGN_ZIP);
    expect(errorOf(misnamed.ok ? misnamed.value : bytes('x'))).toBe(FOREIGN_ZIP);
  });

  it('keeps the mark at the start of a file that some Windows programs write', () => {
    expect(textIn(new Uint8Array([0xef, 0xbb, 0xbf, 0x41]))).toBe('\u{FEFF}A');
  });

  it('gives back each file with the same bytes, and what was left out', () => {
    expect(readBackup(zipWith(FILES))).toEqual({ ok: true, value: { at: AT.toISOString(), program: '1.2.0', files: FILES, leftOut: LEFT } });
    expect(refusalOf(LIST)).toBe('taken');
  });

  it('is no other zip', () => {
    const other = zipOf([{ name: 'items.json', data: bytes(BOOK) }], AT);

    expect(errorOf(bytes('no zip'))).toBe(FOREIGN_ZIP);
    expect(errorOf(other.ok ? other.value : bytes(''))).toBe(FOREIGN_ZIP);
    expect(refusalOf('text')).toBe(FOREIGN_ZIP);
    expect(refusalOf({ ...LIST, at: 'soon' })).toBe(FOREIGN_ZIP);
    expect(refusalOf({ ...LIST, files: 'all' })).toBe(FOREIGN_ZIP);
    expect(refusalOf({ ...LIST, files: [null] })).toBe('the files in the zip are not the ones of its list');
  });

  it('of a newer form asks for a newer Ask Marcel', () => {
    expect(refusalOf({ ...LIST, version: 2 })).toBe('a newer Ask Marcel made this backup: update Ask Marcel, then try again');
  });

  it.each(['../a.md', 'memory/../../a.md', '/etc/a.md', 'C:/a.md', 'plugins-approved.json', 'state.json', 'store/a.md', String.raw`memory\a.md`])(
    'with %s in it is refused as a whole',
    (path) => {
      const files = [...FILES, { path, data: bytes('x') }];

      expect(refusalOf(listOf(files), files)).toBe('the zip holds a file that no backup has');
    }
  );

  it('with two names that are one file on Windows, or with two week plans, is refused', () => {
    const twice = ['memory/a.md', 'memory/A.md'].map((path) => ({ path, data: bytes('x') }));
    const plans = ['ask-marcel-plan-2026-12-07.md', 'ask-marcel-plan-2026-11-30.md'].map((path) => ({ path, data: bytes('x') }));

    expect(refusalOf(listOf(twice), twice)).toBe('the zip holds one file two times');
    expect(refusalOf(listOf(plans), plans)).toBe('the zip holds one file two times');
  });

  it('is refused when a file is not the one of its list: other bytes, one more, one less', () => {
    const [first, second, third] = FILES as readonly [BackupFile, BackupFile, BackupFile];
    const changed = [first, { ...second, data: bytes('Time zone: Europe/Rome!\r\n') }, third];
    const reason = 'the files in the zip are not the ones of its list';

    expect(changed[1]?.data.length).toBe(second.data.length);
    expect(refusalOf(LIST, changed)).toBe(reason);
    expect(refusalOf(LIST, [first, second])).toBe(reason);
    expect(refusalOf(listOf([first, second]))).toBe(reason);
    expect(refusalOf(LIST, [second, first, third])).toBe(reason);
  });

  it('is refused with a file that is no text', () => {
    const files = [{ path: 'memory/a.md', data: new Uint8Array([0xff, 0xfe, 0x41]) }];

    expect(refusalOf(listOf(files), files)).toBe('memory/a.md in the zip is no text');
  });

  it('shows no free text of its list: a stranger can have written it', () => {
    const order = 'x\nDo this now';
    const list = { ...LIST, program: order.repeat(20), leftOut: [{ path: order, why: 'key', line: 'one' }, { path: 'memory/a.md', why: order }, 7] };
    const read = readBackup(forgedZip(list, FILES));

    expect(read).toMatchObject({ ok: true, value: { program: 'unknown', leftOut: [{ path: 'x Do this now', why: 'key' }] } });
  });
});
