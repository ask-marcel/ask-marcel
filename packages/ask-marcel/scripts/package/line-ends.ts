/*
 * The guard on the shell scripts of a zip. bash on Linux and Mac reads a CR byte as a part of the line, so a script
 * with Windows line ends does not run there. The build refuses each .sh file with a CR byte, also with mixed line
 * ends or a lone CR: one CR can break a line, and no script of the package needs one. The guard reads the files and
 * changes none of them.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const CR = 0x0d;

// Each .sh file under `folder` that holds a CR byte, as a path from `folder` with `/`, in a fixed order.
const shellFilesWithCr = (folder: string): ReadonlyArray<string> =>
  readdirSync(folder, { recursive: true, encoding: 'utf8' })
    .map((entry) => entry.replaceAll('\\', '/'))
    .filter((entry) => entry.endsWith('.sh') && readFileSync(path.join(folder, entry)).includes(CR))
    .toSorted((one, other) => Number(one > other) - Number(one < other));

export const checkShellLineEnds = (folder: string): void => {
  const refused = shellFilesWithCr(folder);
  if (refused.length === 0) return;
  throw new Error(
    [
      'a .sh file with a CR byte (a Windows line end) is in the zip, and bash on Linux and Mac does not run it.',
      'Save each file with LF line ends only (the .gitattributes of the repository asks for LF), then build again:',
      ...refused.map((file) => `  - ${file}`),
    ].join('\n')
  );
};
