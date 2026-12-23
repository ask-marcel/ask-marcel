import { describe, expect, it } from 'bun:test';
import { createHash } from 'node:crypto';
import { macSignatureOf } from './mac-signature.ts';

const PAGE = 4096;
const CODE = 2 * PAGE;
const LC_CODE_SIGNATURE = 0x1d;
const CS_ADHOC = 0x2;
const CS_LINKER_SIGNED = 0x2_00_00;

type Program = { readonly signed: boolean; readonly flags?: number; readonly changeAfterSigning?: boolean };

// A small 64-bit Mach-O for arm64: the header, one load command, two pages of code, and a code signature (a super
// blob with one code directory that holds the SHA-256 of each page).
const programOf = (program: Program): Buffer => {
  const code = Buffer.alloc(CODE, 0x5a);
  code.writeUInt32LE(0xfe_ed_fa_cf, 0);
  code.writeUInt32LE(0x01_00_00_0c, 4);
  code.writeUInt32LE(program.signed ? 1 : 0, 16);
  code.writeUInt32LE(program.signed ? 16 : 0, 20);
  if (!program.signed) return code;
  const directory = Buffer.alloc(44 + 2 * 32);
  directory.writeUInt32BE(0xfa_de_0c_02, 0);
  directory.writeUInt32BE(directory.length, 4);
  directory.writeUInt32BE(0x2_04_00, 8);
  directory.writeUInt32BE(program.flags ?? CS_ADHOC | CS_LINKER_SIGNED, 12);
  directory.writeUInt32BE(44, 16);
  directory.writeUInt32BE(2, 28);
  directory.writeUInt32BE(CODE, 32);
  directory.writeUInt8(32, 36);
  directory.writeUInt8(2, 37);
  directory.writeUInt8(12, 39);
  const blob = Buffer.alloc(20);
  blob.writeUInt32BE(0xfa_de_0c_c0, 0);
  blob.writeUInt32BE(blob.length + directory.length, 4);
  blob.writeUInt32BE(1, 8);
  blob.writeUInt32BE(0, 12);
  blob.writeUInt32BE(20, 16);
  code.writeUInt32LE(LC_CODE_SIGNATURE, 32);
  code.writeUInt32LE(16, 36);
  code.writeUInt32LE(CODE, 40);
  code.writeUInt32LE(blob.length + directory.length, 44);
  for (const page of [0, 1])
    createHash('sha256')
      .update(code.subarray(page * PAGE, (page + 1) * PAGE))
      .digest()
      .copy(directory, 44 + page * 32);
  if (program.changeAfterSigning === true) code.writeUInt8(0x00, PAGE + 10);
  return Buffer.concat([code, blob, directory]);
};

describe('the signature block of the Mac program', () => {
  it('an ad-hoc signature whose page hashes match the program is present, ad-hoc and linker-signed, with each page checked', () => {
    expect(macSignatureOf(programOf({ signed: true }))).toEqual({ kind: 'present', adhoc: true, linkerSigned: true, pages: 2, pagesMatch: true });
  });

  it('a program that changed after its signature has a block whose pages do not match: macOS stops such a program', () => {
    expect(macSignatureOf(programOf({ signed: true, changeAfterSigning: true }))).toEqual({ kind: 'present', adhoc: true, linkerSigned: true, pages: 2, pagesMatch: false });
    expect(macSignatureOf(programOf({ signed: true, flags: 0 }))).toEqual({ kind: 'present', adhoc: false, linkerSigned: false, pages: 2, pagesMatch: true });
  });

  it('a program with no signature command has no block, and a file that is not a 64-bit Mach-O is named', () => {
    expect(macSignatureOf(programOf({ signed: false }))).toEqual({ kind: 'none' });
    expect(macSignatureOf(Buffer.from('MZ not a Mach-O program'))).toEqual({ kind: 'not-mach-o' });
  });

  it('a signature block with no code directory is named as such', () => {
    const program = programOf({ signed: true });
    program.writeUInt32BE(0, CODE + 8);

    expect(macSignatureOf(program)).toEqual({ kind: 'no-code-directory' });
  });

  it('a code directory with a hash type that the check does not know cannot match', () => {
    const program = programOf({ signed: true });
    // The code directory starts after the 20 bytes of the super blob; its hash type is at byte 37.
    program.writeUInt8(9, CODE + 20 + 37);

    expect(macSignatureOf(program)).toEqual({ kind: 'present', adhoc: true, linkerSigned: true, pages: 2, pagesMatch: false });
  });
});
