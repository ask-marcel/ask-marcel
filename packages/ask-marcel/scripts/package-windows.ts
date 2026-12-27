#!/usr/bin/env bun
/*
 * Makes the Windows zip from the folder that `build-package.ts --for-signing` left. It has no certificate and no secret.
 *
 * For a release it takes the signed program of the signing job, and refuses a program that is not the program of the
 * build plus a signature (scripts/package/signed-copy.ts), so the signing job can change nothing else. For a rehearsal
 * it takes the program with no signature (--unsigned), and refuses that for the package of a release run.
 *
 * Usage:
 *   bun --no-install scripts/package-windows.ts <folder of the package> <signed program> <record.json>
 *   bun --no-install scripts/package-windows.ts <folder of the package> --unsigned
 *   The zip and its .sha256 file go into dist/.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { checkStage, zipStage } from './package/finish.ts';
import { checkPlaywright } from './package/playwright-folder.ts';
import type { SignedBy } from './package/sign.ts';
import { isSignedCopyOf } from './package/signed-copy.ts';

type Info = { readonly version: string; readonly platform: string; readonly signer: unknown; readonly exe: string; readonly run?: string };

const [folder, signedProgram, recordFile] = process.argv.slice(2);
const unsigned = signedProgram === '--unsigned';
if (folder === undefined || signedProgram === undefined || (recordFile === undefined && !unsigned))
  throw new Error('usage: package-windows.ts <folder of the package> <signed program> <record.json>, or <folder of the package> --unsigned');

const PLATFORM = 'win-x64';
const DIST = path.join(process.cwd(), 'dist');
const stage = path.resolve(folder);
const versionPath = path.join(stage, 'VERSION.json');
const info = JSON.parse(readFileSync(versionPath, 'utf8')) as Info;
const program = path.join(stage, info.exe);
if (info.platform !== PLATFORM || info.signer !== null) throw new Error(`${versionPath} is not the unsigned package of ${PLATFORM}`);
if (unsigned && info.run !== undefined) throw new Error('this is the package of a release run: its program must have a signature. No zip is made.');

if (recordFile !== undefined) {
  if (!isSignedCopyOf(readFileSync(program), readFileSync(signedProgram))) throw new Error('the signed program is not the program of the build plus a signature. No zip is made.');
  // Only the known fields go into VERSION.json.
  const { subjectSha256, issuer, thumbprint, timestampUrl, tool, signedAt } = JSON.parse(readFileSync(recordFile, 'utf8')) as SignedBy;
  const signer: SignedBy = { subjectSha256, issuer, thumbprint, timestampUrl, tool, signedAt };
  copyFileSync(signedProgram, program);
  writeFileSync(versionPath, `${JSON.stringify({ ...info, signer }, undefined, 2)}\n`);
}
checkStage(stage);
checkPlaywright(stage);
mkdirSync(DIST, { recursive: true });
const { zip, sha256 } = zipStage({ stage, dist: DIST, platform: PLATFORM, program: path.basename(program) });
console.log(JSON.stringify({ platform: PLATFORM, zip, sha256, signed: !unsigned }, undefined, 2));
