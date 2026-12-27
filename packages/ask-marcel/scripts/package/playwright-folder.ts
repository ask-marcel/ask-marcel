/*
 * Playwright cannot be inside the program: it lies in bin/node_modules, in the version that auth installs. The installer
 * of the browser is a script of Playwright that runs with the program as its runtime, and that runtime follows the nearest
 * tsconfig.json or jsconfig.json above a script. An empty one in bin/node_modules is always the nearest, so the settings
 * of a project that holds the skill do not count.
 */
import { cpSync, existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const NEEDED = [path.join('playwright', 'package.json'), path.join('playwright-core', 'package.json'), 'tsconfig.json'];

export const writeNearestSettings = (modules: string): void => writeFileSync(path.join(modules, 'tsconfig.json'), '{}\n');

// `from`: the node_modules folder of the office tools. `bin`: the folder of the program.
export const copyPlaywright = (from: string, bin: string): void => {
  const modules = path.join(bin, 'node_modules');
  for (const name of ['playwright', 'playwright-core']) cpSync(path.join(from, name), path.join(modules, name), { recursive: true });
  writeNearestSettings(modules);
};

export const checkPlaywright = (stage: string): void => {
  const absent = NEEDED.filter((file) => !existsSync(path.join(stage, 'bin', 'node_modules', file)));
  if (absent.length > 0) throw new Error(`bin/node_modules of the package has no ${absent.join(', ')}`);
};
