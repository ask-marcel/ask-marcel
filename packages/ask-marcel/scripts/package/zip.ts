/*
 * The zip of a package, written here and not by the Windows tar: a file on Windows has no executable mark, so a
 * zip made by tar on Windows gives a program that Linux and Mac do not start. This writer marks each entry as
 * made on Unix with its mode: 0755 for the programs that the build names, 0644 for each other file. Windows
 * ignores the mode. The files are compressed with DEFLATE. No ZIP64: the build refuses a package of 4 GB or
 * 65,535 files or more.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';

export type ZipFolder = {
  // The folder that holds `top`; the zip holds `top` as its one top folder.
  readonly parent: string;
  readonly top: string;
  readonly zip: string;
  // The programs of the package, as paths from `top` with `/` (for example `bin/ask-marcel`).
  readonly executables: ReadonlyArray<string>;
  // The time of each entry (the build time), in UTC.
  readonly at: Date;
};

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

type Entry = { readonly name: Buffer; readonly crc: number; readonly size: number; readonly packed: Buffer; readonly mode: number; readonly offset: number };

// The DOS time and date of a zip entry: two seconds is the smallest step.
const dosTimeOf = (at: Date): { readonly time: number; readonly date: number } => ({
  time: (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | Math.floor(at.getUTCSeconds() / 2),
  date: ((at.getUTCFullYear() - DOS_YEAR) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate(),
});

// The 26 bytes that the local header and the central header share: from the version needed to the extra field
// length (0).
const sharedFields = (entry: Entry, at: { readonly time: number; readonly date: number }): Buffer => {
  const fields = Buffer.alloc(26);
  fields.writeUInt16LE(VERSION_NEEDED, 0);
  fields.writeUInt16LE(UTF8_NAMES, 2);
  fields.writeUInt16LE(DEFLATE, 4);
  fields.writeUInt16LE(at.time, 6);
  fields.writeUInt16LE(at.date, 8);
  fields.writeUInt32LE(entry.crc, 10);
  fields.writeUInt32LE(entry.packed.length, 14);
  fields.writeUInt32LE(entry.size, 18);
  fields.writeUInt16LE(entry.name.length, 22);
  return fields;
};

const localHeader = (entry: Entry, at: { readonly time: number; readonly date: number }): Buffer => {
  const signature = Buffer.alloc(4);
  signature.writeUInt32LE(0x04_03_4b_50, 0);
  return Buffer.concat([signature, sharedFields(entry, at), entry.name]);
};

const centralHeader = (entry: Entry, at: { readonly time: number; readonly date: number }): Buffer => {
  const head = Buffer.alloc(6);
  head.writeUInt32LE(0x02_01_4b_50, 0);
  head.writeUInt16LE(MADE_ON_UNIX, 4);
  // After the shared fields: the comment length (0), the disk (0), the internal attributes (0), the external
  // attributes (the Unix mode in the high 16 bits) and the offset of the local header.
  const tail = Buffer.alloc(14);
  tail.writeUInt32LE(((REGULAR_FILE | entry.mode) << 16) >>> 0, 6);
  tail.writeUInt32LE(entry.offset, 10);
  return Buffer.concat([head, sharedFields(entry, at), tail, entry.name]);
};

const endRecord = (count: number, size: number, offset: number): Buffer => {
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06_05_4b_50, 0);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(size, 12);
  end.writeUInt32LE(offset, 16);
  return end;
};

// Each file under `top`, as a path from `top` with `/`, in a fixed order (by UTF-16 code unit, with no locale).
const filesOf = (folder: string): ReadonlyArray<string> =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .map((entry) => entry.replaceAll('\\', '/'))
    .filter((entry) => statSync(path.join(folder, entry)).isFile())
    .toSorted((one, other) => Number(one > other) - Number(one < other));

export const zipFolder = (options: ZipFolder): string => {
  const folder = path.join(options.parent, options.top);
  const files = filesOf(folder);
  const missing = options.executables.filter((program) => !files.includes(program));
  if (missing.length > 0) throw new Error(`the zip has no file ${missing.join(', ')} to mark as a program`);
  if (files.length >= MOST_ENTRIES) throw new Error(`the zip cannot hold ${files.length} files with no ZIP64`);
  const at = dosTimeOf(options.at);
  const parts: Buffer[] = [];
  const entries: Entry[] = [];
  let offset = 0;
  for (const file of files) {
    const data = readFileSync(path.join(folder, file));
    const mode = options.executables.includes(file) ? PROGRAM_MODE : FILE_MODE;
    const entry: Entry = { name: Buffer.from(`${options.top}/${file}`, 'utf8'), crc: Bun.hash.crc32(data), size: data.length, packed: deflateRawSync(data), mode, offset };
    const local = localHeader(entry, at);
    parts.push(local, entry.packed);
    entries.push(entry);
    offset += local.length + entry.packed.length;
  }
  const central = Buffer.concat(entries.map((entry) => centralHeader(entry, at)));
  if (offset + central.length > MOST_BYTES) throw new Error('the zip is 4 GB or more, and this writer has no ZIP64');
  writeFileSync(options.zip, Buffer.concat([...parts, central, endRecord(entries.length, central.length, offset)]));
  return options.zip;
};
