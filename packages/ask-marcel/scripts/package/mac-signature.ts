/*
 * What the build can see of the code signature of the Mac program, with no Mac. Apple Silicon starts only a signed
 * program (an ad-hoc signature is enough), and the Bun documentation does not say if a program that Bun makes on
 * Windows has one. This reads the 64-bit Mach-O: the LC_CODE_SIGNATURE load command, the super blob that it points
 * to, and the code directory in it. It then hashes each page of the program and compares it with the code directory.
 *
 * `pagesMatch: true` shows that the block fits the bytes of the program. It does not show that macOS accepts it:
 * only a start on a Mac shows that.
 */
import { createHash } from 'node:crypto';

export type MacSignature =
  | { readonly kind: 'not-mach-o' }
  | { readonly kind: 'none' }
  | { readonly kind: 'no-code-directory' }
  | { readonly kind: 'present'; readonly adhoc: boolean; readonly linkerSigned: boolean; readonly pages: number; readonly pagesMatch: boolean };

const MACH_O_64 = 0xfe_ed_fa_cf;
const HEADER = 32;
const LC_CODE_SIGNATURE = 0x1d;
const CODE_DIRECTORY = 0xfa_de_0c_02;
const CS_ADHOC = 0x2;
const CS_LINKER_SIGNED = 0x2_00_00;
const HASHES: Readonly<Record<number, string>> = { 1: 'sha1', 2: 'sha256' };

// The offset of the signature block, from the LC_CODE_SIGNATURE load command, or undefined.
const signatureOffsetOf = (program: Buffer): number | undefined => {
  const commands = program.readUInt32LE(16);
  let at = HEADER;
  for (let index = 0; index < commands; index += 1) {
    if (program.readUInt32LE(at) === LC_CODE_SIGNATURE) return program.readUInt32LE(at + 8);
    at += program.readUInt32LE(at + 4);
  }
  return undefined;
};

// The offset of the code directory in the super blob: each index entry is a type and an offset from the blob.
const codeDirectoryOf = (program: Buffer, blob: number): number | undefined => {
  const count = program.readUInt32BE(blob + 8);
  for (let index = 0; index < count; index += 1) {
    const offset = blob + program.readUInt32BE(blob + 16 + index * 8);
    if (program.readUInt32BE(offset) === CODE_DIRECTORY) return offset;
  }
  return undefined;
};

// Does the hash of each page of the program, up to the code limit, match its slot in the code directory?
const pagesMatchOf = (program: Buffer, directory: number): boolean => {
  // A hash type that this check does not know cannot be compared.
  const algorithm = HASHES[program.readUInt8(directory + 37)];
  if (algorithm === undefined) return false;
  const hashOffset = directory + program.readUInt32BE(directory + 16);
  const slots = program.readUInt32BE(directory + 28);
  const codeLimit = program.readUInt32BE(directory + 32);
  const hashSize = program.readUInt8(directory + 36);
  const page = 2 ** program.readUInt8(directory + 39);
  for (let slot = 0; slot < slots; slot += 1) {
    const actual = createHash(algorithm)
      .update(program.subarray(slot * page, Math.min((slot + 1) * page, codeLimit)))
      .digest();
    if (!actual.equals(program.subarray(hashOffset + slot * hashSize, hashOffset + (slot + 1) * hashSize))) return false;
  }
  return true;
};

export const macSignatureOf = (program: Buffer): MacSignature => {
  if (program.length < HEADER || program.readUInt32LE(0) !== MACH_O_64) return { kind: 'not-mach-o' };
  const blob = signatureOffsetOf(program);
  if (blob === undefined) return { kind: 'none' };
  const directory = codeDirectoryOf(program, blob);
  if (directory === undefined) return { kind: 'no-code-directory' };
  const flags = program.readUInt32BE(directory + 12);
  return {
    kind: 'present',
    adhoc: (flags & CS_ADHOC) !== 0,
    linkerSigned: (flags & CS_LINKER_SIGNED) !== 0,
    pages: program.readUInt32BE(directory + 28),
    pagesMatch: pagesMatchOf(program, directory),
  };
};
