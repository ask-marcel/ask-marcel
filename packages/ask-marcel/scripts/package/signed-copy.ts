/*
 * The check that a signed Windows program is the program of the build plus a signature, and nothing more. The job that
 * signs also runs the installer and the program of the certificate company, so the job that makes the zip does not
 * trust the file that comes back: each byte must be the byte of the build, except the three places that an
 * Authenticode signature changes in a PE file: the checksum, the entry of the certificate table, and the table itself
 * at the end of the file (after zero bytes up to a multiple of 8).
 */
const PE_OFFSET_AT = 0x3c;
const PE_MARK = 0x00_00_45_50;
const PE32_PLUS = 0x02_0b;
const OPTIONAL_HEADER = 24;
const CHECKSUM = OPTIONAL_HEADER + 64;
const CERTIFICATE_TABLE = OPTIONAL_HEADER + 144;
const ALIGNMENT = 8;

// The offset of the PE header of a 64-bit Windows program, or undefined for another file.
const headerOf = (program: Buffer): number | undefined => {
  if (program.length < PE_OFFSET_AT + 4) return undefined;
  const at = program.readUInt32LE(PE_OFFSET_AT);
  if (program.length < at + CERTIFICATE_TABLE + 8) return undefined;
  return program.readUInt32LE(at) === PE_MARK && program.readUInt16LE(at + OPTIONAL_HEADER) === PE32_PLUS ? at : undefined;
};

// The bytes of the program with the checksum and the entry of the certificate table set to zero.
const withoutSignatureFields = (program: Buffer, header: number): Buffer => {
  const copy = Buffer.from(program);
  copy.fill(0, header + CHECKSUM, header + CHECKSUM + 4);
  copy.fill(0, header + CERTIFICATE_TABLE, header + CERTIFICATE_TABLE + 8);
  return copy;
};

export const isSignedCopyOf = (unsigned: Buffer, signed: Buffer): boolean => {
  const header = headerOf(unsigned);
  // The program of the build is a 64-bit Windows program that has no signature yet.
  if (header === undefined || headerOf(signed) !== header || unsigned.readUInt32LE(header + CERTIFICATE_TABLE) !== 0) return false;
  const table = signed.readUInt32LE(header + CERTIFICATE_TABLE);
  const size = signed.readUInt32LE(header + CERTIFICATE_TABLE + 4);
  const atTheEnd = size > 0 && table === Math.ceil(unsigned.length / ALIGNMENT) * ALIGNMENT && table + size === signed.length;
  if (!atTheEnd || signed.subarray(unsigned.length, table).some((byte) => byte !== 0)) return false;
  return withoutSignatureFields(signed.subarray(0, unsigned.length), header).equals(withoutSignatureFields(unsigned, header));
};
