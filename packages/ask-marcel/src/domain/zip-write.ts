import { deflateRawSync } from 'node:zlib';
import type { Result } from './result.ts';
import { err, ok } from './result.ts';

// A zip with DEFLATE and with no ZIP64: the package of a release and the backup of a work folder. Each entry is marked as made
// on Unix with its mode, and Windows ignores the mode. `zip-read.ts` reads it back, and takes only these headers.

// The bytes of a file at its path in the zip, with `/`. `isProgram`: the entry gets the mode 0755 in place of 0644.
export type ZipFile = { readonly name: string; readonly data: Uint8Array; readonly isProgram?: boolean };

const PROGRAM_MODE = 0o755;
const FILE_MODE = 0o644;
const REGULAR_FILE = 0o10_0000;
const MADE_ON_UNIX = (3 << 8) | 20;
const VERSION_NEEDED = 20;
const UTF8_NAMES = 0x08_00;
const DEFLATE = 8;
const MOST_ENTRIES = 0xff_ff;
const MOST_BYTES = 0xff_ff_ff_ff;
const DOS_YEAR = 1980;

export type DosTime = { readonly time: number; readonly date: number };
// What the two headers of a file say about it.
export type ZipEntry = {
  readonly name: Uint8Array;
  readonly crc: number;
  readonly size: number;
  readonly packedSize: number;
  readonly mode: number;
  readonly offset: number;
  readonly at: DosTime;
};

// The DOS time and date of a zip entry: two seconds is the smallest step.
const dosTimeOf = (at: Date): DosTime => ({
  time: (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | Math.floor(at.getUTCSeconds() / 2),
  date: ((at.getUTCFullYear() - DOS_YEAR) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate(),
});

// The 26 bytes that the local header and the central header share: from the version needed to the extra field
// length (0).
const sharedFields = (entry: ZipEntry): Buffer => {
  const fields = Buffer.alloc(26);
  fields.writeUInt16LE(VERSION_NEEDED, 0);
  fields.writeUInt16LE(UTF8_NAMES, 2);
  fields.writeUInt16LE(DEFLATE, 4);
  fields.writeUInt16LE(entry.at.time, 6);
  fields.writeUInt16LE(entry.at.date, 8);
  fields.writeUInt32LE(entry.crc, 10);
  fields.writeUInt32LE(entry.packedSize, 14);
  fields.writeUInt32LE(entry.size, 18);
  fields.writeUInt16LE(entry.name.length, 22);
  return fields;
};

export const localHeader = (entry: ZipEntry): Buffer => {
  const signature = Buffer.alloc(4);
  signature.writeUInt32LE(0x04_03_4b_50, 0);
  return Buffer.concat([signature, sharedFields(entry), entry.name]);
};

export const centralHeader = (entry: ZipEntry): Buffer => {
  const head = Buffer.alloc(6);
  head.writeUInt32LE(0x02_01_4b_50, 0);
  head.writeUInt16LE(MADE_ON_UNIX, 4);
  // After the shared fields: the comment length (0), the disk (0), the internal attributes (0), the external
  // attributes (the Unix mode in the high 16 bits) and the offset of the local header.
  const tail = Buffer.alloc(14);
  tail.writeUInt32LE(((REGULAR_FILE | entry.mode) << 16) >>> 0, 6);
  tail.writeUInt32LE(entry.offset, 10);
  return Buffer.concat([head, sharedFields(entry), tail, entry.name]);
};

export const endRecord = (count: number, size: number, offset: number): Buffer => {
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06_05_4b_50, 0);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return end;
};

// `at`: the time of each entry, in UTC.
export const zipOf = (files: ReadonlyArray<ZipFile>, at: Date): Result<Uint8Array, string> => {
  if (files.length >= MOST_ENTRIES) return err(`the zip cannot hold ${files.length} files with no ZIP64`);
  const parts: Uint8Array[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const { name, data, isProgram = false } of files) {
    const packed = deflateRawSync(data);
    const mode = isProgram ? PROGRAM_MODE : FILE_MODE;
    const entry = { name: Buffer.from(name, 'utf8'), crc: Bun.hash.crc32(data), size: data.length, packedSize: packed.length, mode, offset, at: dosTimeOf(at) };
    const local = localHeader(entry);
    parts.push(local, packed);
    central.push(centralHeader(entry));
    offset += local.length + packed.length;
  }
  const headers = Buffer.concat(central);
  if (offset + headers.length > MOST_BYTES) return err('the zip is 4 GB or more, and this writer has no ZIP64');
  return ok(Buffer.concat([...parts, headers, endRecord(files.length, headers.length, offset)]));
};
