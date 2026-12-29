#!/usr/bin/env bun
/*
 * Compares and unzips each zip on Windows the way steps 3 and 4 of INSTALL.md tell an agent, for a user whose name has letters
 * that the code page of Windows lacks. The tar of Windows opens no file in such a folder, so step 4 must not use it. Both
 * commands are read from INSTALL.md itself.
 *
 * Usage: bun --no-install scripts/smoke-unzip.ts <zip> ...
 */
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const powershell = path.join(process.env['SystemRoot'] ?? String.raw`C:\Windows`, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const install = readFileSync(path.join(import.meta.dir, '..', '..', '..', 'skills', 'ask-marcel', 'INSTALL.md'), 'utf8');
const compare = /`(certutil [^`]+)`/.exec(install)?.[1];
const unzip = /^4\. .*?`([^`]+)` \(PowerShell\)/m.exec(install)?.[1];
if (compare === undefined || unzip === undefined) throw new Error('INSTALL.md names no command for Windows in step 3 or step 4');

const root = mkdtempSync(path.join(tmpdir(), 'unzip-'));
const zips = process.argv.slice(2).map((file) => path.resolve(file));
const results: boolean[] = [];

for (const [at, zip] of zips.entries()) {
  for (const user of ['Zoé Łukasz', '山田 太郎']) {
    const base = path.join(root, String(at), user);
    const [from, into] = [path.join(base, path.basename(zip)), path.join(base, 'new')];
    mkdirSync(into, { recursive: true });
    copyFileSync(zip, from);
    const run = (line: string): { readonly code: number; readonly text: string } => {
      const command = line.replace('<zip>', () => from).replace('<new>', () => into);
      // Restricted: no script may run, as on a computer that nobody changed.
      const done = Bun.spawnSync([powershell, '-NoProfile', '-ExecutionPolicy', 'Restricted', '-Command', command], { cwd: root, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' });
      return { code: done.exitCode, text: `${done.stdout.toString()}${done.stderr.toString()}`.trim() };
    };
    const sum = new Bun.CryptoHasher('sha256').update(readFileSync(zip)).digest('hex');
    const [compared, unzipped] = [run(compare), run(unzip)];
    const isThere = ['VERSION.json', 'bin/node_modules/playwright/package.json'].every((file) => existsSync(path.join(into, 'ask-marcel', file)));
    const isGood = compared.text.includes(sum) && unzipped.code === 0 && isThere;
    results.push(isGood);
    console.log(`${path.basename(zip)}, ${user}: ${isGood ? 'ok' : 'FAILED'}`);
    if (!isGood) console.log(`${compared.text}\n${unzipped.text}`);
  }
}
rmSync(root, { recursive: true, force: true });
const passed = results.length > 0 && results.every(Boolean);
console.log(`smoke of the unzip: ${passed ? 'ok' : 'FAILED'}`);
process.exit(passed ? 0 : 1);
