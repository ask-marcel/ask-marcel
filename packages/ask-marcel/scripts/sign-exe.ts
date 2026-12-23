#!/usr/bin/env bun
/*
 * Signs one program in the signing job of the release workflow, and writes what the signature leaves into a file for
 * the job that makes the zip. It uses scripts/package/sign.ts, as a signed local build does.
 *
 * It needs no installed package and starts no program of the build: while this job has the certificate, it runs only
 * this script, signtool and PowerShell. The smoke test of the zip starts the signed program later, in another job.
 * The record holds the SHA-256 of the subject of the certificate, not the subject: it can hold the name of a person.
 *
 * Usage: bun --no-install scripts/sign-exe.ts <program> <record.json>
 *   with ASK_MARCEL_SIGN_THUMBPRINT and ASK_MARCEL_TIMESTAMP_URL (see scripts/package/sign.ts)
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { signerFromEnv, signFile } from './package/sign.ts';

const [program, recordFile] = process.argv.slice(2);
if (program === undefined || recordFile === undefined) throw new Error('usage: sign-exe.ts <program> <record.json>');
const signer = signerFromEnv();
if (signer === undefined) throw new Error('no ASK_MARCEL_SIGN_THUMBPRINT: nothing can be signed.');

const record = signFile(path.resolve(program), signer);
writeFileSync(recordFile, `${JSON.stringify(record, undefined, 2)}\n`);
console.log(`signed: ${path.basename(program)}`);
