#!/usr/bin/env bun
/*
 * Writes the notes of a release: the section of the version in CHANGELOG.md, then the files with their SHA-256 and
 * which program has a signature (scripts/package/notes.ts). The notes name no signer.
 *
 * Usage (from packages/ask-marcel): bun --no-install scripts/release-notes.ts <version> <folder of the zips> > notes.md
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { changesOf, notesOf } from './package/notes.ts';

const [version, folder] = process.argv.slice(2);
if (version === undefined || folder === undefined) throw new Error('usage: release-notes.ts <version> <folder of the zips>');
const sums = readdirSync(folder)
  .filter((name) => name.endsWith('.sha256'))
  .toSorted((a, b) => a.localeCompare(b))
  .map((name) => readFileSync(path.join(folder, name), 'utf8'));
if (sums.length !== 3) throw new Error(`${folder} has ${sums.length} .sha256 files, not 3`);
const changes = changesOf(readFileSync('CHANGELOG.md', 'utf8'), version);
await Bun.write(Bun.stdout, notesOf(changes, sums));
