import { inflateRawSync } from 'node:zlib';
import type { Result } from './result.ts';
import { err, ok } from './result.ts';
import type { ZipEntry, ZipFile } from './zip-write.ts';
import { centralHeader, endRecord, localHeader } from './zip-write.ts';

// Reads a zip of `zip-write.ts`, and no other one. A zip can say one thing in two places, and two programs then see two
// different files in it. So each header is made again from what was read, and must have the same bytes. That refuses a link, a
// password, a comment, a gap and each other form too.

export const FOREIGN_ZIP = 'this is not a zip that Ask Marcel made, or it was changed or cut';

const CENTRAL_SIZE = 46;
const END_SIZE = 22;
const UTF8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

const nameOf = (name: Uint8Array): string | undefined => {
  try {
    return UTF8.decode(name);
  } catch {
    return undefined;
  }
};

const unpack = (packed: Uint8Array, size: number): Uint8Array | undefined => {
  try {
    // It stops at the size that the zip names, so a small file cannot fill the memory.
    const data = inflateRawSync(packed, { maxOutputLength: Math.max(size, 1) });
    return data.length === size ? data : undefined;
  } catch {
    return undefined;
  }
};

const isAt = (zip: Buffer, offset: number, part: Uint8Array): boolean => zip.subarray(offset, offset + part.length).equals(part);

// The central headers from `start` on, one after the other. Undefined: not the form of this program.
const entriesIn = (zip: Buffer, start: number, count: number): ReadonlyArray<ZipEntry> | undefined => {
  const entries: ZipEntry[] = [];
  const end = zip.length - END_SIZE;
  let at = start;
  for (let read = 0; read < count; read += 1) {
    if (at + CENTRAL_SIZE > end) return undefined;
    const entry = {
      at: { time: zip.readUInt16LE(at + 12), date: zip.readUInt16LE(at + 14) },
      crc: zip.readUInt32LE(at + 16),
      packedSize: zip.readUInt32LE(at + 20),
      size: zip.readUInt32LE(at + 24),
      name: zip.subarray(at + CENTRAL_SIZE, at + CENTRAL_SIZE + zip.readUInt16LE(at + 28)),
      mode: zip.readUInt16LE(at + 40) & 0o777,
      offset: zip.readUInt32LE(at + 42),
    };
    if (!isAt(zip, at, centralHeader(entry))) return undefined;
    entries.push(entry);
    at += CENTRAL_SIZE + entry.name.length;
  }
  return at === end ? entries : undefined;
};

type Packed = { readonly name: string; readonly entry: ZipEntry; readonly packed: Uint8Array };

// The files from the first byte on, with nothing between two of them.
const packedIn = (zip: Buffer, start: number, entries: ReadonlyArray<ZipEntry>): ReadonlyArray<Packed> | undefined => {
  const found: Packed[] = [];
  let at = 0;
  for (const entry of entries) {
    const [name, local] = [nameOf(entry.name), localHeader(entry)];
    const dataAt = at + local.length;
    if (name === undefined || entry.offset !== at || !isAt(zip, at, local)) return undefined;
    at = dataAt + entry.packedSize;
    found.push({ name, entry, packed: zip.subarray(dataAt, at) });
  }
  const names = new Set(found.map(({ name }) => name));
  return at === start && names.size === found.length ? found : undefined;
};

const partsOf = (zip: Buffer): ReadonlyArray<Packed> | undefined => {
  const end = zip.length - END_SIZE;
  if (end < 0) return undefined;
  const [count, size, start] = [zip.readUInt16LE(end + 8), zip.readUInt32LE(end + 12), zip.readUInt32LE(end + 16)];
  const entries = isAt(zip, end, endRecord(count, size, start)) && start + size === end ? entriesIn(zip, start, count) : undefined;
  return entries === undefined ? undefined : packedIn(zip, start, entries);
};

// `most`: the bytes of all files together, unpacked. A name is only a text here: the caller says which ones it takes.
export const readZip = (bytes: Uint8Array, most: number): Result<ReadonlyArray<ZipFile>, string> => {
  const parts = partsOf(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  if (parts === undefined) return err(FOREIGN_ZIP);
  if (parts.reduce((sum, { entry }) => sum + entry.size, 0) > most) return err(`the files in the zip are larger than ${most} bytes`);
  const files: ZipFile[] = [];
  for (const { name, entry, packed } of parts) {
    const data = unpack(packed, entry.size);
    if (data === undefined || Bun.hash.crc32(data) !== entry.crc) return err(`${name} in the zip is damaged`);
    files.push({ name, data });
  }
  return ok(files);
};
