import { describe, expect, it } from 'bun:test';
import { readBackup } from './backup-file.ts';
import { FOREIGN_ZIP, readZip } from './zip-read.ts';
import type { ZipFile } from './zip-write.ts';
import { zipOf } from './zip-write.ts';

const AT = new Date('2026-12-08T07:15:00Z');
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const LIST = { version: 1, program: '1.2.0', at: AT.toISOString(), files: [], leftOut: [] };

const zipWith = (files: ReadonlyArray<ZipFile>): Uint8Array => {
  const zip = zipOf(files, AT);
  if (!zip.ok) throw new Error(zip.error);
  return zip.value;
};
// A zip of the right form, whose list a stranger wrote.
const readOf = (change: object, files: ReadonlyArray<ZipFile> = []): ReturnType<typeof readBackup> => {
  const list = JSON.stringify({ ...LIST, ...change });
  return readBackup(zipWith([{ name: 'backup.json', data: bytes(list) }, ...files]));
};

describe('a backup whose list a stranger wrote', () => {
  it('gives no version that is not a text, and no left-out file whose path is not a text', () => {
    expect(readOf({ program: ['1.2.0'], leftOut: [{ path: 5, why: 'key' }] })).toEqual({ ok: true, value: { at: LIST.at, program: 'unknown', files: [], leftOut: [] } });
  });

  it('is of no newer form when its version is a text', () => {
    expect(readOf({ version: '2' })).toEqual({ ok: false, error: FOREIGN_ZIP });
  });

  it('has room for a list above the 50 MB of the files, and the files are compared then', () => {
    const large = { name: 'memory/a.md', data: new Uint8Array(51 * 1024 * 1024) };

    expect(readOf({}, [large])).toEqual({ ok: false, error: 'the files in the zip are not the ones of its list' });
  });
});

it('the name of a file in a zip keeps a mark that nobody sees at its start', () => {
  const read = readZip(zipWith([{ name: '\u{FEFF}a.md', data: bytes('x') }]), 10);

  expect(read.ok && read.value.map(({ name }) => name)).toEqual(['\u{FEFF}a.md']);
});
