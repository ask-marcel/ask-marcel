import { describe, expect, it } from 'bun:test';
import path from 'node:path';
import { errorLinesOf, signatureOf } from './sign.ts';

// What signtool prints with /v when a signature fails: the certificate with its names, then the error.
const OUTPUT = [
  'The following certificate was selected:',
  '    Issued to: Open Source Developer, Made-Up Name',
  '    Issued by: Test Issuer',
  '    SHA1 hash: 00AA',
  '',
  'Done Adding Additional Store',
  'SignTool Error: The specified timestamp server either could not be reached',
  'Error information: "Error: SignerSign() failed." (-2146869243/0x80096005)',
  'Number of errors: 1',
].join('\r\n');

// Get-AuthenticodeSignature exists only on Windows: the Linux runner of CI skips this test.
describe.skipIf(process.platform !== 'win32')('the signer of a file', () => {
  it('is the SHA-256 of the subject and the issuer, with no name of the subject', () => {
    const signed = signatureOf(path.join(process.env['SystemRoot'] ?? String.raw`C:\Windows`, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'));

    expect(signed.status).toBe('Valid');
    expect(signed.thumbprint).toMatch(/^[0-9A-F]{40}$/);
    expect(signed.subjectSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(signed.issuer).toStartWith('CN=');
    expect(Object.keys(signed)).toEqual(['status', 'thumbprint', 'subjectSha256', 'issuer']);
  }, 60_000);

  it('a file with no signature has none', () => {
    expect(signatureOf(import.meta.path)).toMatchObject({ thumbprint: '', subjectSha256: '', issuer: '' });
  }, 60_000);
});

describe('the message of a failed signature', () => {
  it('holds the error lines of signtool and no line of the certificate', () => {
    expect(errorLinesOf(OUTPUT)).toBe(
      'SignTool Error: The specified timestamp server either could not be reached\nError information: "Error: SignerSign() failed." (-2146869243/0x80096005)'
    );
  });

  it('says so when signtool gave no error line, and does not print the output', () => {
    expect(errorLinesOf('    Issued to: Made-Up Name\n')).toBe('signtool gave no error line');
  });
});
