#!/usr/bin/env bun
/*
 * Unzips each zip on Windows the way step 4 of INSTALL.md tells an agent, with a user whose name has letters that the code page
 * of Windows lacks: in the folder of the zip and in the folder to unzip into. The tar of Windows refuses such a folder after
 * `-C`, so an install can stop there. The step is read from INSTALL.md itself. Other ways are only shown, not judged.
 *
 * Usage: bun --no-install scripts/smoke-unzip.ts <zip> ...
 */
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const system32 = path.join(process.env['SystemRoot'] ?? String.raw`C:\Windows`, 'System32');
const powershell = path.join(system32, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const install = readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'INSTALL.md'), 'utf8');
const told = /^4\. .*?`([^`]+)` \(PowerShell\)/m.exec(install)?.[1];
if (told === undefined) throw new Error('step 4 of INSTALL.md names no command for Windows');

// `<zip>` and `<new>`: the two paths of INSTALL.md.
const WAYS: Readonly<Record<string, string>> = {
  'INSTALL.md': told,
  'tar -C': 'tar -xf "<zip>" -C "<new>"',
  'tar in the folder': 'Set-Location -LiteralPath "<new>"; tar -xf "<zip>"',
  'Expand-Archive': "Expand-Archive -LiteralPath '<zip>' '<new>'",
  certutil: 'certutil -hashfile "<zip>" SHA256',
};
const FOLDERS = ['plain', 'Zoé Müller', '山田 太郎', 'Łukasz'];
const root = mkdtempSync(path.join(tmpdir(), 'unzip-'));
const zips = process.argv.slice(2).map((file) => path.resolve(file));
let isGood = zips.length > 0;

for (const zip of zips) {
  for (const [at, user] of FOLDERS.entries()) {
    for (const [way, line] of Object.entries(WAYS)) {
      const base = path.join(root, `${path.basename(zip)} ${at} ${way.replaceAll(/\W/g, '')}`, user);
      const [from, into] = [path.join(base, path.basename(zip)), path.join(base, 'new')];
      mkdirSync(into, { recursive: true });
      copyFileSync(zip, from);
      const command = line.replace('<zip>', () => from).replace('<new>', () => into);
      const started = performance.now();
      // No script may run: the default of Windows for a normal user.
      const done = Bun.spawnSync([powershell, '-NoProfile', '-ExecutionPolicy', 'Restricted', '-Command', command], { cwd: root, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
      const isThere = existsSync(path.join(into, 'ask-marcel', 'VERSION.json')) && existsSync(path.join(into, 'ask-marcel', 'bin', 'node_modules', 'playwright', 'package.json'));
      const isOk = done.exitCode === 0 && (way === 'certutil' || isThere);
      console.log(`${path.basename(zip)} | ${user} | ${way} | ${isOk ? 'ok' : 'FAILED'} | ${Math.round(performance.now() - started)} ms`);
      if (!isOk) console.log(`  exit ${done.exitCode} ${done.stderr.toString().trim().slice(0, 400)}`);
      if (way === 'INSTALL.md') isGood &&= isOk;
      rmSync(base, { recursive: true, force: true });
    }
  }
}
rmSync(root, { recursive: true, force: true });
console.log(`smoke of the unzip: ${isGood ? 'ok' : 'FAILED'}`);
process.exit(isGood ? 0 : 1);
