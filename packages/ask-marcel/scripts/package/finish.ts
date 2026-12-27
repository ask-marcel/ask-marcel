/*
 * The last steps of each zip: the refusals on the folder of the package, the zip, and its checksum file. The build
 * (build-package.ts) and the packaging of the Windows program of a release (package-windows.ts) use the same steps.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { checkShellLineEnds } from './line-ends.ts';
import { checkLicenseFiles } from './notices.ts';
import { checkPlaywright } from './playwright-folder.ts';
import { pluginFilesIn } from './skill-text.ts';
import { workspaceFilesIn } from './tree.ts';
import { zipFolder } from './zip.ts';

// No file of a workspace, no plugin file, and no .sh file with a Windows line end goes into a zip, and each zip has its
// license files, and Playwright beside the program.
export const checkStage = (stage: string): void => {
  const refused = [...workspaceFilesIn(stage), ...pluginFilesIn(stage)];
  if (refused.length > 0) throw new Error(`a file of a workspace or a plugin file is in the package: ${refused.join(', ')}`);
  checkShellLineEnds(stage);
  checkLicenseFiles(stage);
  checkPlaywright(stage);
};

// `stage`: the one top folder of the zip. Its name is the name of the skill.
export type Stage = { readonly stage: string; readonly dist: string; readonly platform: string; readonly program: string };

export const zipStage = ({ stage, dist, platform, program }: Stage): { readonly zip: string; readonly sha256: string } => {
  const top = path.basename(stage);
  const zip = zipFolder({
    parent: path.dirname(stage),
    top,
    zip: path.join(dist, `${top}-${platform}.zip`),
    executables: [`bin/${program}`],
    at: new Date(),
  });
  // The checksum is a separate file of the release: the zip holds the skill text, so its checksum cannot be inside it.
  const sha256 = new Bun.CryptoHasher('sha256').update(readFileSync(zip)).digest('hex');
  writeFileSync(`${zip}.sha256`, `${sha256}  ${path.basename(zip)}\n`);
  return { zip, sha256 };
};
