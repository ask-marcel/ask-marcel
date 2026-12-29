import { describe, expect, it } from 'bun:test';
import { deflateRawSync } from 'node:zlib';
import type { ZipFile } from './zip-write.ts';
import { centralHeader, endRecord, localHeader, zipOf } from './zip-write.ts';
import { FOREIGN_ZIP, readZip } from './zip-read.ts';

const AT = new Date('2026-12-08T08:15:30Z');
const MOST = 1000;
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const FILES: ReadonlyArray<ZipFile> = [
  { name: 'items.json', data: bytes('{"nextId":1,"items":[]}\n') },
  { name: 'memory/café.md', data: bytes('Kim: é 漢字\n') },
  { name: 'memory/empty.md', data: bytes('') },
];
const zipWith = (files: ReadonlyArray<ZipFile>): Uint8Array => {
  const zipped = zipOf(files, AT);
  if (!zipped.ok) throw new Error(zipped.error);
  return zipped.value;
};
// The names and texts in a zip, or why it is refused.
const readOf = (zip: Uint8Array, most = MOST): unknown => {
  const read = readZip(zip, most);
  return read.ok ? read.value.map(({ name, data }) => [name, Buffer.from(data).toString()]) : read.error;
};

// A zip that keeps each rule of the form, with one entry that says something else about itself.
const ENTRY = { name: bytes('a.md'), crc: Bun.hash.crc32(bytes('abc')), size: 3, mode: 0o644, offset: 0, at: { time: 0, date: 33 } };
const packed = deflateRawSync('abc');
const forged = (change: Partial<typeof ENTRY>, data = packed): Uint8Array => {
  const entry = { ...ENTRY, packedSize: data.length, ...change };
  const [local, central] = [localHeader(entry), centralHeader(entry)];
  return Buffer.concat([local, data, central, endRecord(1, central.length, local.length + data.length)]);
};

describe('a zip of Ask Marcel', () => {
  it('gives back each file with its name and its bytes', () => {
    expect(readOf(zipWith(FILES))).toEqual([
      ['items.json', '{"nextId":1,"items":[]}\n'],
      ['memory/café.md', 'Kim: é 漢字\n'],
      ['memory/empty.md', ''],
    ]);
    expect(readOf(zipWith([]))).toEqual([]);
    expect(readOf(forged({}))).toEqual([['a.md', 'abc']]);
  });

  // A backup must come back in each later version, so this one was made once and never changes.
  it('of the first version can still be read', () => {
    const kept = 'UEsDBBQAAAgIAO9BiFzCQSQ1BQAAAAMAAAAEAAAAYS5tZEtMSgYAUEsBAhQDFAAACAgA70GIXMJBJDUFAAAAAwAAAAQAAAAAAAAAAAAAAKSBAAAAAGEubWRQSwUGAAAAAAEAAQAyAAAAJwAAAAAA';

    expect(readOf(Buffer.from(kept, 'base64'))).toEqual([['a.md', 'abc']]);
  });

  it('with one changed byte, at any place, is refused or gives the same files', () => {
    const zip = zipWith(FILES);
    const good = readOf(zip);
    const changed = Array.from(zip, (byte, at) => readOf(zip.with(at, byte ^ 0x41)));

    expect(changed.filter((read) => typeof read !== 'string' && !Bun.deepEquals(read, good))).toEqual([]);
    // Only bits that the packed form does not use can change with no harm.
    expect(changed.filter((read) => typeof read !== 'string').length).toBeLessThan(4);
  });

  it('that was cut at any place is refused', () => {
    const zip = zipWith(FILES);

    const cut = Array.from(zip, (_, end) => readOf(zip.slice(0, end)));

    expect(new Set(cut)).toEqual(new Set([FOREIGN_ZIP]));
  });

  it('with more bytes before, after or between its files is refused', () => {
    const zip = zipWith(FILES);
    const [local, more] = [localHeader({ ...ENTRY, packedSize: packed.length }), bytes('x')];
    const between = centralHeader({ ...ENTRY, packedSize: packed.length });
    const gap = Buffer.concat([local, packed, more, between, endRecord(1, between.length, local.length + packed.length + 1)]);

    const [after, before] = [Buffer.concat([zip, more]), Buffer.concat([more, zip])];

    expect([after, before, gap].map((one) => readOf(one))).toEqual([FOREIGN_ZIP, FOREIGN_ZIP, FOREIGN_ZIP]);
  });

  it('is refused when it would unpack to more than the limit, before anything is unpacked', () => {
    const zip = zipWith(FILES);
    const size = FILES.reduce((sum, { data }) => sum + data.length, 0);

    expect(readOf(zip, size)).toBeArrayOfSize(3);
    expect(readOf(zip, size - 1)).toBe(`the files in the zip are larger than ${size - 1} bytes`);
  });

  it('is refused when an entry unpacks to more or to less than it says: a zip bomb', () => {
    const bomb = deflateRawSync(new Uint8Array(50_000_000));

    expect(readOf(forged({ size: 3 }, bomb))).toBe('a.md in the zip is damaged');
    expect(readOf(forged({ size: 4 }))).toBe('a.md in the zip is damaged');
    expect(readOf(forged({ size: 2 }))).toBe('a.md in the zip is damaged');
    expect(readOf(forged({ crc: 1 }))).toBe('a.md in the zip is damaged');
  });

  it('is refused with a link in it, with a name that is no text, and with one name two times', () => {
    // 0o12_0000 in place of 0o10_0000: a link of Unix.
    expect(readOf(forged({ mode: 0o2_0777 }))).toBe(FOREIGN_ZIP);
    const noText = new Uint8Array([0xff, 0xfe]);
    expect(readOf(forged({ name: noText }))).toBe(FOREIGN_ZIP);
    expect(readOf(zipWith([...FILES, ...FILES]))).toBe(FOREIGN_ZIP);
  });
});

describe('the writer', () => {
  it('refuses more files than a zip can hold', () => {
    const many = Array.from({ length: 65_535 }, () => ({ name: 'a', data: bytes('') }));

    expect(zipOf(many, AT)).toEqual({ ok: false, error: 'the zip cannot hold 65535 files with no ZIP64' });
  });
});
