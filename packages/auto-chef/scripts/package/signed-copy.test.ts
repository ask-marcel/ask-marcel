import { describe, expect, it } from 'bun:test';
import { isSignedCopyOf } from './signed-copy.ts';

const PE_AT = 0x80;
const OPTIONAL = PE_AT + 24;
const CHECKSUM = OPTIONAL + 64;
const TABLE = OPTIONAL + 144;

// A small file with the header fields of a 64-bit Windows program. Its length is not a multiple of 8.
const program = (): Buffer => {
  const bytes = Buffer.alloc(1021, 0x41);
  bytes.writeUInt32LE(PE_AT, 0x3c);
  bytes.writeUInt32LE(0x00_00_45_50, PE_AT);
  bytes.writeUInt16LE(0x02_0b, OPTIONAL);
  bytes.writeUInt32LE(0, CHECKSUM);
  bytes.fill(0, TABLE, TABLE + 8);
  return bytes;
};

// The program as signtool leaves it: zero bytes up to a multiple of 8, the certificate table, and the two header fields.
const signed = (from: Buffer, certificate: Buffer = Buffer.alloc(64, 0x53)): Buffer => {
  const padded = Buffer.concat([from, Buffer.alloc((8 - (from.length % 8)) % 8)]);
  const bytes = Buffer.concat([padded, certificate]);
  bytes.writeUInt32LE(0x12_34_56_78, CHECKSUM);
  bytes.writeUInt32LE(padded.length, TABLE);
  bytes.writeUInt32LE(certificate.length, TABLE + 4);
  return bytes;
};

const changed = (bytes: Buffer, at: number): Buffer => {
  const copy = Buffer.from(bytes);
  copy.writeUInt8(copy.readUInt8(at) ^ 1, at);
  return copy;
};

const GOOD = signed(program());
const passes = (bytes: Buffer, build: Buffer = program()): boolean => isSignedCopyOf(build, bytes);

describe('a signed program against the program of the build', () => {
  it('the same program with a signature passes', () => {
    expect(passes(GOOD)).toBe(true);
  });

  it('one other byte in the header, in the program or in the filler before the signature is refused', () => {
    const places = [2, CHECKSUM - 1, TABLE + 8, 700, 1020, 1022];

    expect(places.filter((at) => passes(changed(GOOD, at)))).toEqual([]);
  });

  it('bytes after the signature, a signature at another place and a file with no signature are refused', () => {
    const more = Buffer.concat([GOOD, Buffer.from('more')]);
    const elsewhere = Buffer.from(GOOD);
    elsewhere.writeUInt32LE(GOOD.readUInt32LE(TABLE) + 8, TABLE);
    const empty = signed(program(), Buffer.alloc(0));

    expect([more, elsewhere, program(), empty].map((bytes) => passes(bytes))).toEqual([false, false, false, false]);
  });

  it('a program of the build that has a signature already, and a file that is not a 64-bit Windows program, are refused', () => {
    const text = Buffer.from('text');
    const not64 = changed(program(), OPTIONAL);

    expect(passes(signed(GOOD), GOOD)).toBe(false);
    expect(passes(text, text)).toBe(false);
    expect(passes(changed(GOOD, OPTIONAL), not64)).toBe(false);
  });
});
