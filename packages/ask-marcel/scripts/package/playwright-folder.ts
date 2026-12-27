/*
 * Playwright cannot be inside the program: it lies in bin/node_modules, in the version that auth installs. What a script of
 * Playwright loads must come from that folder too, and never from a project that holds the skill:
 *
 *   tsconfig.json
 *     The installer of the browser is a script of Playwright that runs with the program as its runtime, and that runtime
 *     follows the nearest tsconfig.json or jsconfig.json above a script. An empty one here is always the nearest.
 *   a file for each optional package
 *     Playwright asks for some packages that it does not bring, and goes on without them. The search for a package goes up
 *     through all folders above, so each of them has a file here, which says that the package is not there.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import path from 'node:path';

const PLAYWRIGHT = ['playwright', 'playwright-core'] as const;
// Everything that a file of Playwright asks for and that the package does not hold. A new name stops the build: look first
// whether Playwright works without it. Each has a real file at its place, because the program does not follow `exports` of
// a package.json for a file outside itself, and then searches above.
const LEFT_OUT = [
  'bufferutil/index.js',
  'chromium-bidi/lib/cjs/bidiMapper/BidiMapper.js',
  'chromium-bidi/lib/cjs/cdp/CdpConnection.js',
  'electron/index.js',
  'fsevents/index.js',
  'utf-8-validate/index.js',
] as const;

const leaveOut = (modules: string, file: string): void => {
  const [name = ''] = file.split('/', 1);
  mkdirSync(path.dirname(path.join(modules, file)), { recursive: true });
  writeFileSync(path.join(modules, name, 'package.json'), `${JSON.stringify({ name, version: '0.0.0', private: true })}\n`);
  writeFileSync(path.join(modules, file), `throw Object.assign(new Error("Cannot find module '${name}'"), { code: 'MODULE_NOT_FOUND' });\n`);
};

// `from`: the node_modules folder of the office tools. `bin`: the folder of the program.
export const copyPlaywright = (from: string, bin: string): void => {
  const modules = path.join(bin, 'node_modules');
  for (const name of PLAYWRIGHT) cpSync(path.join(from, name), path.join(modules, name), { recursive: true });
  for (const file of LEFT_OUT) leaveOut(modules, file);
  writeFileSync(path.join(modules, 'tsconfig.json'), '{}\n');
};

// What the files of Playwright ask for by a fixed name, for example `electron/index.js`.
const askedIn = (modules: string): ReadonlyArray<string> => {
  if (!existsSync(modules)) return [];
  const scanner = new Bun.Transpiler({ loader: 'js' });
  const files = [...new Bun.Glob(`{${PLAYWRIGHT.join(',')}}/**/*.{js,mjs,cjs}`).scanSync({ cwd: modules, dot: true })];
  const asked = files.flatMap((file) => scanner.scanImports(readFileSync(path.join(modules, file), 'utf8').replace(/^#!.*/, '')).map((one) => one.path));
  return [...new Set(asked.filter((one) => !/^[./]/.test(one) && !isBuiltin(one)))];
};

const ENDS = /\.(?:js|mjs|cjs|json)$/;
const isIn = (modules: string, asked: string): boolean => (ENDS.test(asked) ? [asked] : [`${asked}.js`, `${asked}/index.js`]).some((file) => existsSync(path.join(modules, file)));

export const checkPlaywright = (stage: string): void => {
  const modules = path.join(stage, 'bin', 'node_modules');
  const needed = [...PLAYWRIGHT.map((name) => `${name}/package.json`), 'tsconfig.json', ...askedIn(modules)];
  const absent = needed.filter((one) => !isIn(modules, one));
  if (absent.length > 0) throw new Error(`bin/node_modules of the package has no ${absent.join(', ')}; review scripts/package/playwright-folder.ts`);
};
