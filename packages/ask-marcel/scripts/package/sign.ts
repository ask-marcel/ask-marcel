/*
 * Authenticode signing of the exes of the package. The certificate is in the Windows certificate store of the
 * current user only while the owner is connected in SimplySign Desktop (Certum's cloud certificate). The build
 * gets only the thumbprint and the time-stamp server from the environment: never a key, a token or a file, and
 * never a thumbprint in the code or the docs (a new issue of the certificate changes it).
 *
 *   ASK_MARCEL_SIGN_THUMBPRINT   the SHA-1 thumbprint of the code-signing certificate (Cert:\CurrentUser\My)
 *   ASK_MARCEL_TIMESTAMP_URL     the RFC 3161 time-stamp server (the README names the one that Certum documents)
 *   SIGNTOOL                    the path of signtool.exe, when it is not on the PATH or in the Windows SDK
 *
 * With signtool: `signtool sign /sha1 <thumbprint> /tr <url> /td sha256 /fd sha256 /v <file>`, then
 * `signtool verify /pa /all <file>`. Without signtool, the same certificate signs through PowerShell
 * `Set-AuthenticodeSignature`. After the signature, each exe must give the status Valid with that thumbprint,
 * and it must start. The certificate has a monthly limit of signatures: tests and local builds do not sign.
 *
 * The release workflow signs in a job of its own (scripts/sign-exe.ts): signFile signs and checks, and starts nothing.
 * The subject of the certificate can hold the name of a person, so this file gives only the SHA-256 of it, and no
 * message prints it. get-tools.ps1 pins the same SHA-256 and the issuer, which is a company.
 */
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

export type Signer = { readonly thumbprint: string; readonly timestampUrl: string };
// What a signature leaves, with no name of a person. `subjectSha256`: the SHA-256 of the subject of the certificate, as
// the certificate holds it (DER bytes), in lower case.
export type SignedBy = {
  readonly subjectSha256: string;
  readonly issuer: string;
  readonly thumbprint: string;
  readonly timestampUrl: string;
  readonly tool: string;
  readonly signedAt: Readonly<Record<string, string>>;
};

export const signerFromEnv = (): Signer | undefined => {
  const thumbprint = (process.env['ASK_MARCEL_SIGN_THUMBPRINT'] ?? '').replaceAll(' ', '').toUpperCase();
  if (thumbprint === '') return undefined;
  const timestampUrl = process.env['ASK_MARCEL_TIMESTAMP_URL'] ?? '';
  if (timestampUrl === '') throw new Error('ASK_MARCEL_SIGN_THUMBPRINT is set, but ASK_MARCEL_TIMESTAMP_URL is not: name the RFC 3161 time-stamp server.');
  return { thumbprint, timestampUrl };
};

// The newest signtool.exe of the Windows SDK, or the one that SIGNTOOL or the PATH names.
const signtoolPath = (): string | undefined => {
  const named = process.env['SIGNTOOL'] ?? Bun.which('signtool');
  if (named !== undefined && named !== null) return named;
  const kits = path.join(process.env['ProgramFiles(x86)'] ?? String.raw`C:\Program Files (x86)`, 'Windows Kits', '10', 'bin');
  if (!existsSync(kits)) return undefined;
  const versions = readdirSync(kits)
    .filter((name) => /^\d+\./.test(name))
    .toSorted((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  return versions.map((version) => path.join(kits, version, 'x64', 'signtool.exe')).find((candidate) => existsSync(candidate));
};

const powershell = (script: string): string => {
  const run = Bun.spawnSync(['powershell', '-NoProfile', '-NonInteractive', '-Command', script], { stdout: 'pipe', stderr: 'pipe' });
  if (run.exitCode !== 0) throw new Error(`powershell failed: ${run.stderr.toString().trim()}`);
  return run.stdout.toString().trim();
};

// A single-quoted PowerShell string: a quote inside is doubled.
const quoted = (text: string): string => `'${text.replaceAll("'", "''")}'`;

const storePathOf = (signer: Signer): string => path.win32.join(String.raw`Cert:\CurrentUser\My`, signer.thumbprint);

// The certificate is in the store only while the owner is connected in SimplySign Desktop.
const checkCertificate = (signer: Signer): void => {
  if (powershell(`Test-Path -LiteralPath ${quoted(storePathOf(signer))}`) !== 'True') {
    throw new Error('the code-signing certificate is not in the Windows store of the current user: connect SimplySign Desktop, then run the build again.');
  }
};

// The error and warning lines of signtool. With /v it also prints the certificate ("Issued to: <name>"), and that
// name must not go into a log.
export const errorLinesOf = (...outputs: ReadonlyArray<string>): string => {
  const lines = outputs
    .join('\n')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => /^(?:signtool )?(?:error|warning)\b/i.test(line));
  return lines.length === 0 ? 'signtool gave no error line' : lines.join('\n');
};

const signOne = (file: string, signer: Signer, signtool: string | undefined): void => {
  if (signtool === undefined) {
    const certificate = `(Get-Item ${quoted(storePathOf(signer))})`;
    const status = powershell(
      `(Set-AuthenticodeSignature -LiteralPath ${quoted(file)} -Certificate ${certificate} -HashAlgorithm SHA256 -TimestampServer ${quoted(signer.timestampUrl)}).Status`
    );
    if (status !== 'Valid') throw new Error(`cannot sign ${file}: Set-AuthenticodeSignature gave ${status}`);
    return;
  }
  const run = Bun.spawnSync([signtool, 'sign', '/sha1', signer.thumbprint, '/tr', signer.timestampUrl, '/td', 'sha256', '/fd', 'sha256', '/v', file], {
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (run.exitCode !== 0) throw new Error(`cannot sign ${file}: ${errorLinesOf(run.stdout.toString(), run.stderr.toString())}`);
  const verify = Bun.spawnSync([signtool, 'verify', '/pa', '/all', file], { stdout: 'pipe', stderr: 'pipe' });
  if (verify.exitCode !== 0) throw new Error(`signtool verify refuses ${file}: ${errorLinesOf(verify.stdout.toString(), verify.stderr.toString())}`);
};

export type Signature = { readonly status: string; readonly thumbprint: string; readonly subjectSha256: string; readonly issuer: string };

// The signature that a file has. A file with none gives the status NotSigned and empty texts.
export const signatureOf = (file: string): Signature => {
  const script = [
    `$s = Get-AuthenticodeSignature -LiteralPath ${quoted(file)}`,
    '$c = $s.SignerCertificate',
    "$h = if ($null -eq $c) { '' } else { [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($c.SubjectName.RawData)) -replace '-', '' }",
    "@($s.Status, $c.Thumbprint, $h, $c.Issuer) -join '|'",
  ].join('; ');
  const [status = '', thumbprint = '', subjectSha256 = '', issuer = ''] = powershell(script).split('|', 4);
  return { status, thumbprint, subjectSha256: subjectSha256.toLowerCase(), issuer };
};

// The signer of a file, after a check that the signature is Valid and made with the thumbprint.
const verifiedSigner = (file: string, signer: Signer): Pick<SignedBy, 'subjectSha256' | 'issuer'> => {
  const { status, thumbprint, subjectSha256, issuer } = signatureOf(file);
  if (status !== 'Valid' || thumbprint !== signer.thumbprint) throw new Error(`${file}: the signature is ${status} with ${thumbprint}, not Valid with ${signer.thumbprint}`);
  return { subjectSha256, issuer };
};

// Signs one file and checks its signature. It does not start the file.
export const signFile = (file: string, signer: Signer): SignedBy => {
  checkCertificate(signer);
  const signtool = signtoolPath();
  signOne(file, signer, signtool);
  const signedBy = verifiedSigner(file, signer);
  return {
    ...signedBy,
    thumbprint: signer.thumbprint,
    timestampUrl: signer.timestampUrl,
    tool: signtool === undefined ? 'Set-AuthenticodeSignature' : 'signtool',
    signedAt: { [path.basename(file)]: new Date().toISOString() },
  };
};

// Signs the exe, checks its signature, and starts it, so that a signature that breaks the exe stops the build.
// `starts` gives the arguments that make the exe print and end.
export const signExe = (file: string, starts: ReadonlyArray<string>, signer: Signer): SignedBy => {
  const signed = signFile(file, signer);
  const run = Bun.spawnSync([file, ...starts], { stdout: 'pipe', stderr: 'pipe', stdin: 'ignore' });
  if (run.exitCode !== 0) throw new Error(`${file} does not start after its signature (exit ${run.exitCode})`);
  console.log(`signed: ${path.basename(file)}`);
  return signed;
};
