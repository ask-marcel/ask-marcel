/*
 * The zip of a package, written here and not by the Windows tar: a file on Windows has no executable mark, so a
 * zip made by tar on Windows gives a program that Linux and Mac do not start. The writer (src/domain/zip-write.ts)
 * marks each entry as made on Unix with its mode: 0755 for the programs that the build names, 0644 for each other
 * file. No ZIP64: the build refuses a package of 4 GB or 65,535 files or more.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { zipOf } from '../../src/domain/zip-write.ts';

export type ZipFolder = {
  // The folder that holds `top`; the zip holds `top` as its one top folder.
  readonly parent: string;
  readonly top: string;
  readonly zip: string;
  // The programs of the package, as paths from `top` with `/` (for example `bin/ask-marcel`).
  readonly executables: ReadonlyArray<string>;
  // The time of each entry (the build time), in UTC.
  readonly at: Date;
};

// Each file under `top`, as a path from `top` with `/`, in a fixed order (by UTF-16 code unit, with no locale).
const filesOf = (folder: string): ReadonlyArray<string> =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .map((entry) => entry.replaceAll('\\', '/'))
    .filter((entry) => statSync(path.join(folder, entry)).isFile())
    .toSorted((one, other) => Number(one > other) - Number(one < other));

export const zipFolder = (options: ZipFolder): string => {
  const folder = path.join(options.parent, options.top);
  const files = filesOf(folder);
  const missing = options.executables.filter((program) => !files.includes(program));
  if (missing.length > 0) throw new Error(`the zip has no file ${missing.join(', ')} to mark as a program`);
  const zipped = zipOf(
    files.map((file) => ({ name: `${options.top}/${file}`, data: readFileSync(path.join(folder, file)), isProgram: options.executables.includes(file) })),
    options.at
  );
  if (!zipped.ok) throw new Error(zipped.error);
  writeFileSync(options.zip, zipped.value);
  return options.zip;
};
